/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { CircularDependencyError, ContainerDisposedError, DIError, ServiceNotFoundError } from './errors.js';
import { Layer, LayerNodeSymbol, type LayerNode } from './layer.js';
import {
  isDisposableLike,
  isLifecycleService,
  isPromiseLike,
  type LifecycleStage,
  type LifecycleStatus,
} from './lifecycle.js';
import { Scope } from './scope.js';
import {
  formatServiceId,
  isMultiServiceTag,
  isOptionalDep,
  type AnyDepSpec,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type MultiServiceItem,
  type ServiceId,
  type ServiceKey,
  type ServiceType,
} from './service.js';

declare const ContainerProvidedBrand: unique symbol;

type Thunk = () => unknown;
type SingleResolver = (token: AnyServiceId) => Thunk | undefined;
type MultiResolver = (token: AnyMultiServiceTag) => readonly Thunk[];

interface EnvResolver {
  readonly resolveSingle: SingleResolver;
  readonly resolveMulti: MultiResolver;
}

interface CompiledLayer {
  readonly services: ReadonlyMap<AnyServiceId, Thunk>;
  readonly effects: ReadonlyMap<symbol, Thunk>;
  readonly contributions: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>>;
}

interface StackEntry {
  readonly id: symbol;
  readonly token: AnyServiceId | AnyMultiServiceTag;
  depInstances: unknown[] | null;
  depNames: string[] | null;
}

const EMPTY_SERVICES: ReadonlyMap<AnyServiceId, Thunk> = new Map();
const EMPTY_EFFECTS: ReadonlyMap<symbol, Thunk> = new Map();
const EMPTY_CONTRIBS: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>> = new Map();
const EMPTY_UNKNOWN_ARRAY: readonly unknown[] = Object.freeze([]);
const EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);

interface InstanceRecord {
  readonly name: string;
  readonly instance: unknown;
  readonly stage: LifecycleStage;
  readonly depInstances: readonly unknown[];
  readonly depNames: readonly string[];
  readonly overridden: boolean;
  readonly timings: {
    constructMs: number;
    registerMs?: number;
    loadMs?: number;
    startMs?: number;
  };
}

export type LoadStrategy = 'dag' | 'sequential' | 'parallel';

export interface ContainerOptions {
  /**
   * When `true`, exposed services are instantiated lazily on first `get()` call
   * instead of eagerly when the container is created.
   * @default false
   */
  readonly lazy?: boolean;
  /**
   * When `true`, any instantiated service implementing `dispose()` (including `Disposable`
   * and `Bootstrap` subclasses) is automatically registered into the container's `Scope`
   * for LIFO cleanup on container disposal.
   * @default true
   */
  readonly autoDispose?: boolean;
}

export interface StartOptions {
  /**
   * Controls how `load()` hooks execute within each stage (`preload` and `main`):
   * - `'dag'` (default): runs `load()` concurrently while waiting for each service's direct dependencies
   * - `'sequential'`: runs `load()` one by one in topological order
   * - `'parallel'`: runs all `load()` hooks concurrently via `Promise.all`
   * @default 'dag'
   */
  readonly loadStrategy?: LoadStrategy;
  /**
   * When `true`, automatically disposes the container if `register()`, `load()`, or `start()` throws.
   * @default true
   */
  readonly disposeOnError?: boolean;
}

export interface ServiceInspection {
  readonly name: string;
  readonly stage: LifecycleStage;
  readonly dependencies: readonly string[];
  readonly overridden: boolean;
  readonly timings: {
    readonly constructMs: number;
    readonly registerMs?: number;
    readonly loadMs?: number;
    readonly startMs?: number;
  };
}

export interface ContainerInspection {
  readonly status: LifecycleStatus;
  readonly generation: number;
  readonly totalConstructMs: number;
  readonly totalStartMs?: number;
  readonly services: readonly ServiceInspection[];
  readonly multiServices: Readonly<Record<string, number>>;
}

interface RuntimeState {
  readonly compiled: CompiledLayer;
  readonly resolved: Map<AnyServiceId, unknown>;
  readonly scope: Scope;
  readonly records: InstanceRecord[];
  readonly totalConstructMs: number;
}

const disposeSymbol: typeof Symbol.dispose =
  typeof Symbol.dispose === 'symbol' ? Symbol.dispose : (Symbol.for('Symbol.dispose') as unknown as typeof Symbol.dispose);

const asyncDisposeSymbol: typeof Symbol.asyncDispose =
  typeof Symbol.asyncDispose === 'symbol' ? Symbol.asyncDispose : (Symbol.for('Symbol.asyncDispose') as unknown as typeof Symbol.asyncDispose);

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/**
 * Runtime DI container holding resolved service instances, managing their `Scope`,
 * orchestrating 2-stage (`preload` -> `main`) DAG-parallel lifecycles, and supporting `restart()` & `inspect()`.
 */
export class Container<in RProvided = never> {
  declare readonly [ContainerProvidedBrand]: (provided: RProvided) => void;

  private readonly sourceLayer: Layer<never, any>;
  private readonly parent: Container<any> | undefined;
  private readonly containerOptions: ContainerOptions | undefined;
  private readonly lifecycleListeners = new Set<() => void>();

  private state: RuntimeState;
  private status: LifecycleStatus = 'idle';
  private error: unknown = undefined;
  private startPromise: Promise<this> | null = null;
  private totalStartMs: number | undefined = undefined;
  private _generation = 0;

  /** @internal */
  constructor(sourceLayer: Layer<never, any>, state: RuntimeState, parent?: Container<any>, options?: ContainerOptions) {
    this.sourceLayer = sourceLayer;
    this.state = state;
    this.parent = parent;
    this.containerOptions = options;
  }

  get isDisposed(): boolean {
    return this.state.scope.isDisposed;
  }

  get lifecycleStatus(): LifecycleStatus {
    return this.status;
  }

  get lifecycleError(): unknown {
    return this.error;
  }

  /**
   * Incremented on every `restart()` so React consumers re-read freshly constructed services.
   */
  get generation(): number {
    return this._generation;
  }

  /**
   * Subscribes to lifecycle phase transitions and restarts (used by React `useLifecycle()` / `<ServiceProvider>`).
   */
  subscribeLifecycle(listener: () => void): () => void {
    this.lifecycleListeners.add(listener);
    return () => {
      this.lifecycleListeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.lifecycleListeners) {
      listener();
    }
  }

  private setStatus(next: LifecycleStatus): void {
    if (this.status === next) {
      return;
    }

    this.status = next;
    this.notifyListeners();
  }

  private ensureAllConstructed(): void {
    for (const thunk of this.state.compiled.services.values()) {
      thunk();
    }

    for (const thunk of this.state.compiled.effects.values()) {
      thunk();
    }

    for (const contribMap of this.state.compiled.contributions.values()) {
      for (const thunk of contribMap.values()) {
        thunk();
      }
    }
  }

  /**
   * Runs only the synchronous `register(scope)` phase across all stages in topological order.
   * Throws `DIError` if any service returns a Promise from `register()`.
   */
  registerSync(): this {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('register services');
    }

    if (this.status !== 'idle') {
      return this;
    }

    this.ensureAllConstructed();
    this.setStatus('registering');

    try {
      const ordered = [
        ...this.state.records.filter(r => r.stage === 'preload'),
        ...this.state.records.filter(r => r.stage === 'main'),
      ];

      for (const record of ordered) {
        if (isLifecycleService(record.instance) && typeof record.instance.register === 'function') {
          const t0 = nowMs();
          const result = record.instance.register(this.state.scope);

          if (isPromiseLike(result)) {
            throw new DIError('registerSync() encountered an async register() hook. Use `await container.start()` instead.');
          }

          record.timings.registerMs = nowMs() - t0;
        }
      }

      this.setStatus('registered');

      return this;
    } catch (err) {
      this.error = err;
      this.setStatus('failed');
      throw err;
    }
  }

  /**
   * Runs the full 2-stage lifecycle (`preload` -> `main`):
   * Within each stage: `register(scope)` (topological) -> `load(scope)` (DAG-parallel by default) -> `start(scope)`.
   *
   * Idempotent: repeated calls return the same startup promise / resolved container.
   * On failure, automatically rolls back acquired resources (unless `{ disposeOnError: false }`).
   */
  start(options?: StartOptions): Promise<this> {
    if (this.state.scope.isDisposed) {
      return Promise.reject(new ContainerDisposedError('start container'));
    }

    if (this.status === 'ready') {
      return Promise.resolve(this);
    }

    if (this.startPromise !== null) {
      return this.startPromise;
    }

    const loadStrategy: LoadStrategy = options?.loadStrategy ?? 'dag';
    const capturedScope = this.state.scope;

    const runStage = async (stage: LifecycleStage, alreadyRegistered: boolean): Promise<void> => {
      const stageRecords = this.state.records.filter(r => r.stage === stage);

      if (stageRecords.length === 0) {
        return;
      }

      if (stage === 'preload') {
        this.setStatus('preloading');
      }

      // Phase 1: register(scope) in topological order
      if (!alreadyRegistered) {
        if (stage === 'main') {
          this.setStatus('registering');
        }

        for (const record of stageRecords) {
          if (capturedScope.isDisposed) {
            return;
          }

          if (isLifecycleService(record.instance) && typeof record.instance.register === 'function') {
            const t0 = nowMs();
            const res = record.instance.register(capturedScope);

            if (isPromiseLike(res)) {
              await res;
            }

            record.timings.registerMs = nowMs() - t0;
          }
        }

        if (capturedScope.isDisposed) {
          return;
        }

        if (stage === 'main') {
          this.setStatus('registered');
        }
      }

      // Phase 2: load(scope) with chosen strategy (default: DAG-parallel)
      if (stage === 'main') {
        this.setStatus('loading');
      }

      if (loadStrategy === 'sequential') {
        for (const record of stageRecords) {
          if (capturedScope.isDisposed) {
            return;
          }

          if (isLifecycleService(record.instance) && typeof record.instance.load === 'function') {
            const t0 = nowMs();
            await record.instance.load(capturedScope);
            record.timings.loadMs = nowMs() - t0;
          }
        }
      } else if (loadStrategy === 'parallel') {
        await Promise.all(
          stageRecords.map(async record => {
            if (capturedScope.isDisposed) {
              return;
            }

            if (isLifecycleService(record.instance) && typeof record.instance.load === 'function') {
              const t0 = nowMs();
              await record.instance.load(capturedScope);
              record.timings.loadMs = nowMs() - t0;
            }
          }),
        );
      } else {
        // DAG-parallel: each service awaits ONLY its direct dependencies in the current stage.
        const recordByInstance = new Map<unknown, InstanceRecord>();

        for (const record of stageRecords) {
          recordByInstance.set(record.instance, record);
        }

        const loadPromises = new Map<unknown, Promise<void>>();
        const runLoad = (record: InstanceRecord): Promise<void> => {
          const existing = loadPromises.get(record.instance);

          if (existing !== undefined) {
            return existing;
          }

          const promise = (async () => {
            const depRecords: InstanceRecord[] = [];

            for (const dep of record.depInstances) {
              const depRecord = recordByInstance.get(dep);

              if (depRecord !== undefined && depRecord !== record) {
                depRecords.push(depRecord);
              }
            }

            if (depRecords.length > 0) {
              await Promise.all(depRecords.map(runLoad));
            }

            if (capturedScope.isDisposed) {
              return;
            }

            if (isLifecycleService(record.instance) && typeof record.instance.load === 'function') {
              const t0 = nowMs();
              await record.instance.load(capturedScope);
              record.timings.loadMs = nowMs() - t0;
            }
          })();

          loadPromises.set(record.instance, promise);

          return promise;
        };

        await Promise.all(stageRecords.map(runLoad));
      }

      if (capturedScope.isDisposed) {
        return;
      }

      // Phase 3: optional start(scope)
      const startables = stageRecords.filter(
        r => isLifecycleService(r.instance) && typeof r.instance.start === 'function',
      );

      if (startables.length > 0) {
        if (stage === 'main') {
          this.setStatus('starting');
        }

        for (const record of startables) {
          if (capturedScope.isDisposed) {
            return;
          }

          const t0 = nowMs();
          await (record.instance as { start: (scope: Scope) => void | Promise<void> }).start(capturedScope);
          record.timings.startMs = nowMs() - t0;
        }
      }
    };

    const run = async (): Promise<this> => {
      const startTime = nowMs();
      const alreadyRegistered = this.status === 'registered';

      try {
        this.ensureAllConstructed();

        await runStage('preload', alreadyRegistered);

        if (capturedScope.isDisposed) {
          return this;
        }

        await runStage('main', alreadyRegistered);

        if (capturedScope.isDisposed) {
          return this;
        }

        this.totalStartMs = nowMs() - startTime;
        this.setStatus('ready');

        return this;
      } catch (err) {
        this.error = err;
        this.startPromise = null;
        this.setStatus('failed');

        if (options?.disposeOnError !== false && !capturedScope.isDisposed) {
          try {
            await capturedScope.disposeAsync();
          } catch {
            // Preserve the original startup failure if rollback disposal throws.
          }
        }

        throw err;
      }
    };

    this.startPromise = run();

    return this.startPromise;
  }

  /**
   * Synchronously rebuilds a fresh runtime state after disposal (used for StrictMode recovery
   * or resetting a non-started container without running async `start()`).
   */
  rehydrate(): this {
    if (!this.state.scope.isDisposed) {
      this.state.scope.dispose();
    }

    this.state = buildRuntimeState(this.sourceLayer, this.parent, this.containerOptions);
    this._generation += 1;
    this.error = undefined;
    this.totalStartMs = undefined;
    this.startPromise = null;
    this.status = 'idle';
    this.notifyListeners();

    return this;
  }

  /**
   * Unloads/disposes all current services, rebuilds a fresh dependency graph from the
   * original `Layer` recipe, and runs `start(options)` again (replaces CloudBeaver's `App.restart()`).
   */
  async restart(options?: StartOptions): Promise<this> {
    const oldScope = this.state.scope;
    this.startPromise = null;

    if (!oldScope.isDisposed) {
      await oldScope.disposeAsync();
    }

    this.state = buildRuntimeState(this.sourceLayer, this.parent, this.containerOptions);
    this._generation += 1;
    this.error = undefined;
    this.totalStartMs = undefined;
    this.status = 'idle';
    this.notifyListeners();

    return this.start(options);
  }

  /**
   * Resolves a service from this container (or its parent chain).
   * Compile-time checked against `RProvided`!
   */
  get<S extends AnyServiceId>(service: [ServiceKey<S>] extends [RProvided] ? S : never): ServiceType<S> {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    const cached = this.state.resolved.get(service);

    if (cached !== undefined || this.state.resolved.has(service)) {
      return cached as ServiceType<S>;
    }

    const thunk = this.state.compiled.services.get(service);

    if (thunk !== undefined) {
      const value = thunk();
      this.state.resolved.set(service, value);

      return value as ServiceType<S>;
    }

    if (this.parent !== undefined) {
      return this.parent.getUnsafe(service);
    }

    throw new ServiceNotFoundError(service);
  }

  /**
   * Untyped runtime lookup (used internally by React hooks and dynamic lookups).
   */
  getUnsafe<T>(service: ServiceId<T>): T {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    const cached = this.state.resolved.get(service);

    if (cached !== undefined || this.state.resolved.has(service)) {
      return cached as T;
    }

    const thunk = this.state.compiled.services.get(service);

    if (thunk !== undefined) {
      const value = thunk();
      this.state.resolved.set(service, value);

      return value as T;
    }

    if (this.parent !== undefined) {
      return this.parent.getUnsafe(service);
    }

    throw new ServiceNotFoundError(service);
  }

  /**
   * Resolves a service if provided, or returns `undefined` if not present.
   */
  tryGet<T>(service: ServiceId<T>): T | undefined {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    const cached = this.state.resolved.get(service);

    if (cached !== undefined || this.state.resolved.has(service)) {
      return cached as T;
    }

    const thunk = this.state.compiled.services.get(service);

    if (thunk !== undefined) {
      const value = thunk();
      this.state.resolved.set(service, value);

      return value as T;
    }

    if (this.parent !== undefined) {
      return this.parent.tryGet(service);
    }

    return undefined;
  }

  /**
   * Resolves all items contributed to a `MultiServiceTag` across this container and its parent chain.
   * Returns an empty frozen array if nothing was contributed.
   */
  getAll<M extends AnyMultiServiceTag>(multiService: M): readonly MultiServiceItem<M>[] {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    const items: MultiServiceItem<M>[] = [];

    if (this.parent !== undefined) {
      items.push(...this.parent.getAll(multiService));
    }

    const contribMap = this.state.compiled.contributions.get(multiService);

    if (contribMap !== undefined) {
      for (const thunk of contribMap.values()) {
        items.push(thunk() as MultiServiceItem<M>);
      }
    }

    return Object.freeze(items);
  }

  /**
   * Returns `true` if the service is registered in this container or any parent container.
   */
  has(service: AnyServiceId): boolean {
    if (this.state.compiled.services.has(service)) {
      return true;
    }

    return this.parent?.has(service) ?? false;
  }

  /**
   * Creates a child container extending this container with `childLayer`.
   *
   * - `childLayer` may depend on services already provided by this parent container (`RIn` satisfied by `RProvided`).
   * - Services in `childLayer` override parent services for the child container.
   * - The child container has its own `Scope` and lifecycle — starting/disposing it does not affect the parent.
   */
  createChild<ROutChild, RInChild extends RProvided>(
    childLayer: Layer<ROutChild, RInChild>,
    options?: ContainerOptions,
  ): Container<RProvided | ROutChild> {
    return buildContainer<RProvided | ROutChild>(childLayer, this, options);
  }

  /**
   * Runtime version of `createChild` without compile-time `RIn` check
   * (useful for nested React `<ServiceProvider layer={...}>`).
   */
  createChildUnsafe<ROutChild>(
    childLayer: Layer<ROutChild, any>,
    options?: ContainerOptions,
  ): Container<RProvided | ROutChild> {
    return buildContainer<RProvided | ROutChild>(childLayer, this, options);
  }

  /**
   * Returns a deterministic snapshot of the container's dependency graph, override status,
   * multi-service contribution counts, and per-phase startup timings (useful for debugging and AI agents).
   */
  inspect(): ContainerInspection {
    const multiServices: Record<string, number> = {};

    for (const [token, map] of this.state.compiled.contributions) {
      multiServices[token.id] = map.size;
    }

    return {
      status: this.status,
      generation: this._generation,
      totalConstructMs: this.state.totalConstructMs,
      totalStartMs: this.totalStartMs,
      services: this.state.records.map(r => ({
        name: r.name,
        stage: r.stage,
        dependencies: r.depNames,
        overridden: r.overridden,
        timings: { ...r.timings },
      })),
      multiServices,
    };
  }

  /**
   * Disposes all scoped resources and `Disposable` / `Bootstrap` services
   * owned by this container in LIFO order.
   */
  dispose(): void {
    if (this.state.scope.isDisposed) {
      return;
    }

    this.setStatus('disposing');

    try {
      this.state.scope.dispose();
    } finally {
      this.setStatus('disposed');
    }
  }

  /**
   * Asynchronously disposes all scoped resources and `Disposable` / `Bootstrap` services
   * owned by this container in LIFO order.
   */
  async disposeAsync(): Promise<void> {
    if (this.state.scope.isDisposed) {
      return;
    }

    this.setStatus('disposing');

    try {
      await this.state.scope.disposeAsync();
    } finally {
      this.setStatus('disposed');
    }
  }

  [disposeSymbol](): void {
    this.dispose();
  }

  async [asyncDisposeSymbol](): Promise<void> {
    await this.disposeAsync();
  }
}

/**
 * Formats a `ContainerInspection` snapshot into a concise, readable summary (for logs, diagnostics, or agents).
 */
export function formatInspection(inspection: ContainerInspection): string {
  const lines: string[] = [
    `Container [${inspection.status}] gen=${inspection.generation} construct=${inspection.totalConstructMs.toFixed(2)}ms${
      inspection.totalStartMs !== undefined ? ` start=${inspection.totalStartMs.toFixed(2)}ms` : ''
    }`,
  ];

  for (const svc of inspection.services) {
    const deps = svc.dependencies.length > 0 ? ` -> [${svc.dependencies.join(', ')}]` : '';
    const overrideTag = svc.overridden ? ' (overridden)' : '';
    const timingParts = [`construct=${svc.timings.constructMs.toFixed(2)}ms`];

    if (svc.timings.registerMs !== undefined) {
      timingParts.push(`reg=${svc.timings.registerMs.toFixed(2)}ms`);
    }

    if (svc.timings.loadMs !== undefined) {
      timingParts.push(`load=${svc.timings.loadMs.toFixed(2)}ms`);
    }

    if (svc.timings.startMs !== undefined) {
      timingParts.push(`start=${svc.timings.startMs.toFixed(2)}ms`);
    }

    lines.push(`  [${svc.stage}] ${svc.name}${overrideTag}${deps} (${timingParts.join(', ')})`);
  }

  const multiEntries = Object.entries(inspection.multiServices);

  if (multiEntries.length > 0) {
    lines.push(`  Multi-services: ${multiEntries.map(([id, count]) => `${id}(${count})`).join(', ')}`);
  }

  return lines.join('\n');
}

/**
 * Builds a self-contained `Container` from a `Layer`.
 *
 * Only compiles when all required dependencies of `layer` are satisfied (`RIn` is `never`)!
 */
export function createContainer<ROut>(layer: Layer<ROut, never>, options?: ContainerOptions): Container<ROut> {
  return buildContainer(layer, undefined, options);
}

/**
 * Builds a `Container` from a `Layer` and immediately runs its full 2-stage DAG-parallel lifecycle
 * (`preload` -> `main`: `register()` -> `load()` -> `start()`).
 */
export async function startContainer<ROut>(
  layer: Layer<ROut, never>,
  options?: ContainerOptions & StartOptions,
): Promise<Container<ROut>> {
  const container = createContainer(layer, options);
  return container.start(options);
}

interface CompileContext {
  readonly scope: Scope;
  readonly stack: StackEntry[];
  readonly records: InstanceRecord[];
  readonly seenInstances: Set<unknown>;
  readonly autoDispose: boolean;
}

function buildContainer<ROut>(
  layer: Layer<never, any>,
  parent: Container<any> | undefined,
  options?: ContainerOptions,
): Container<ROut> {
  const state = buildRuntimeState(layer, parent, options);
  return new Container<ROut>(layer, state, parent, options);
}

function buildRuntimeState(
  layer: Layer<never, any>,
  parent: Container<any> | undefined,
  options?: ContainerOptions,
): RuntimeState {
  const scope = new Scope();
  const memo = new Map<symbol, unknown>();
  const activeOverrides = new Map<AnyServiceId, Thunk>();

  const ctx: CompileContext = {
    scope,
    stack: [],
    records: [],
    seenInstances: new Set(),
    autoDispose: options?.autoDispose ?? true,
  };

  const rootEnv: EnvResolver = {
    resolveSingle: token => {
      if (parent !== undefined && parent.has(token)) {
        return () => parent.getUnsafe(token);
      }

      return undefined;
    },
    resolveMulti: token => {
      if (parent !== undefined) {
        return [() => parent.getAll(token)];
      }

      return [];
    },
  };

  const t0 = nowMs();
  const compiled = compileNode(layer[LayerNodeSymbol], rootEnv, activeOverrides, memo, ctx, false);
  const resolved = new Map<AnyServiceId, unknown>();

  if (!options?.lazy) {
    try {
      for (const [token, thunk] of compiled.services) {
        resolved.set(token, thunk());
      }

      for (const thunk of compiled.effects.values()) {
        thunk();
      }

      for (const contribMap of compiled.contributions.values()) {
        for (const thunk of contribMap.values()) {
          thunk();
        }
      }
    } catch (error) {
      try {
        scope.dispose();
      } catch {
        // Preserve the original build error if rollback disposal also throws.
      }

      throw error;
    }
  }

  return {
    compiled,
    resolved,
    scope,
    records: ctx.records,
    totalConstructMs: nowMs() - t0,
  };
}

function collectProvidedTokens(node: LayerNode, target = new Set<AnyServiceId>()): Set<AnyServiceId> {
  switch (node._tag) {
    case 'Empty':
    case 'Effect':
    case 'Contribute':
      return target;
    case 'Single':
      target.add(node.token);
      return target;
    case 'Merge':
      collectProvidedTokens(node.left, target);
      collectProvidedTokens(node.right, target);

      return target;
    case 'Wire':
      for (const child of node.layers) {
        collectProvidedTokens(child, target);
      }

      return target;
    case 'Provide':
      if (node.mergeOutput) {
        collectProvidedTokens(node.provider, target);
      }

      collectProvidedTokens(node.target, target);

      return target;
    case 'Override':
      collectProvidedTokens(node.base, target);
      collectProvidedTokens(node.overrides, target);

      return target;
    case 'Fresh':
      return collectProvidedTokens(node.inner, target);
  }
}

function mergeContributions(
  left: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>>,
  right: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>>,
): ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>> {
  if (left.size === 0) {
    return right;
  }

  if (right.size === 0) {
    return left;
  }

  const merged = new Map<AnyMultiServiceTag, Map<symbol, Thunk>>();

  for (const [token, map] of left) {
    merged.set(token, new Map(map));
  }

  for (const [token, map] of right) {
    let bucket = merged.get(token);

    if (bucket === undefined) {
      bucket = new Map();
      merged.set(token, bucket);
    }

    for (const [id, thunk] of map) {
      bucket.set(id, thunk);
    }
  }

  return merged;
}

function recordDep(frame: StackEntry, instance: unknown, name: string): void {
  if (frame.depInstances === null) {
    frame.depInstances = [instance];
  } else if (!frame.depInstances.includes(instance)) {
    frame.depInstances.push(instance);
  }

  if (frame.depNames === null) {
    frame.depNames = [name];
  } else if (!frame.depNames.includes(name)) {
    frame.depNames.push(name);
  }
}

function makeDepResolver(env: EnvResolver, ownerName: string, currentFrame: StackEntry): <D extends AnyDepSpec>(dep: D) => ServiceType<D> {
  return <D extends AnyDepSpec>(dep: D): ServiceType<D> => {
    if (isOptionalDep(dep)) {
      const depThunk = env.resolveSingle(dep.service);

      if (depThunk === undefined) {
        return undefined as ServiceType<D>;
      }

      const value = depThunk();
      recordDep(currentFrame, value, formatServiceId(dep.service));

      return value as ServiceType<D>;
    }

    if (isMultiServiceTag(dep)) {
      const thunks = env.resolveMulti(dep);
      const items: unknown[] = [];

      for (const thunk of thunks) {
        const val = thunk();

        if (Array.isArray(val) && Object.isFrozen(val)) {
          // Parent container's getAll() result
          for (const item of val) {
            items.push(item);

            if (currentFrame.depInstances === null) {
              currentFrame.depInstances = [item];
            } else if (!currentFrame.depInstances.includes(item)) {
              currentFrame.depInstances.push(item);
            }
          }
        } else {
          items.push(val);

          if (currentFrame.depInstances === null) {
            currentFrame.depInstances = [val];
          } else if (!currentFrame.depInstances.includes(val)) {
            currentFrame.depInstances.push(val);
          }
        }
      }

      if (currentFrame.depNames === null) {
        currentFrame.depNames = [dep.id];
      } else if (!currentFrame.depNames.includes(dep.id)) {
        currentFrame.depNames.push(dep.id);
      }

      return Object.freeze(items) as ServiceType<D>;
    }

    const depThunk = env.resolveSingle(dep);

    if (depThunk === undefined) {
      throw new ServiceNotFoundError(dep, `required while building "${ownerName}"`);
    }

    const value = depThunk();
    recordDep(currentFrame, value, formatServiceId(dep));

    return value as ServiceType<D>;
  };
}

function createSingleThunk(
  node: Extract<LayerNode, { _tag: 'Single' }>,
  env: EnvResolver,
  memo: Map<symbol, unknown>,
  ctx: CompileContext,
  isOverriddenBranch: boolean,
): Thunk {
  return () => {
    if (memo.has(node.id)) {
      return memo.get(node.id);
    }

    const cycleIndex = ctx.stack.findIndex(entry => entry.id === node.id);

    if (cycleIndex !== -1) {
      throw new CircularDependencyError([...ctx.stack.slice(cycleIndex).map(entry => entry.token), node.token]);
    }

    const ownerName = formatServiceId(node.token);
    const frame: StackEntry = {
      id: node.id,
      token: node.token,
      depInstances: null,
      depNames: null,
    };

    ctx.stack.push(frame);

    try {
      const t0 = nowMs();
      const instance = node.build({
        scope: ctx.scope,
        resolve: makeDepResolver(env, ownerName, frame),
      });

      const constructMs = nowMs() - t0;
      memo.set(node.id, instance);

      if (instance !== null && (typeof instance === 'object' || typeof instance === 'function') && !ctx.seenInstances.has(instance)) {
        ctx.seenInstances.add(instance);
        const stage: LifecycleStage = isLifecycleService(instance) && instance.lifecycleStage === 'preload' ? 'preload' : 'main';

        ctx.records.push({
          name: ownerName,
          instance,
          stage,
          depInstances: frame.depInstances ?? EMPTY_UNKNOWN_ARRAY,
          depNames: frame.depNames ?? EMPTY_STRING_ARRAY,
          overridden: isOverriddenBranch,
          timings: { constructMs },
        });

        if (ctx.autoDispose && isDisposableLike(instance)) {
          ctx.scope.onDispose(() => instance.dispose());
        }
      }

      return instance;
    } finally {
      ctx.stack.pop();
    }
  };
}

function compileNode(
  node: LayerNode,
  env: EnvResolver,
  activeOverrides: Map<AnyServiceId, Thunk>,
  memo: Map<symbol, unknown>,
  ctx: CompileContext,
  isOverriddenBranch: boolean,
): CompiledLayer {
  switch (node._tag) {
    case 'Empty':
      return {
        services: EMPTY_SERVICES,
        effects: EMPTY_EFFECTS,
        contributions: EMPTY_CONTRIBS,
      };

    case 'Single': {
      const thunk = createSingleThunk(node, env, memo, ctx, isOverriddenBranch);

      return {
        services: new Map([[node.token, thunk]]),
        effects: EMPTY_EFFECTS,
        contributions: EMPTY_CONTRIBS,
      };
    }

    case 'Effect': {
      const thunk: Thunk = () => {
        if (memo.has(node.id)) {
          return memo.get(node.id);
        }

        const frame: StackEntry = {
          id: node.id,
          token: { id: node.name } as unknown as AnyServiceId,
          depInstances: null,
          depNames: null,
        };

        ctx.stack.push(frame);

        try {
          const t0 = nowMs();
          const lifecycle = node.build({
            scope: ctx.scope,
            resolve: makeDepResolver(env, node.name, frame),
          });

          const constructMs = nowMs() - t0;
          memo.set(node.id, lifecycle);

          if (!ctx.seenInstances.has(lifecycle)) {
            ctx.seenInstances.add(lifecycle);
            ctx.records.push({
              name: `effect:${node.name}`,
              instance: lifecycle,
              stage: node.stage,
              depInstances: frame.depInstances ?? EMPTY_UNKNOWN_ARRAY,
              depNames: frame.depNames ?? EMPTY_STRING_ARRAY,
              overridden: isOverriddenBranch,
              timings: { constructMs },
            });
          }

          return lifecycle;
        } finally {
          ctx.stack.pop();
        }
      };

      return {
        services: EMPTY_SERVICES,
        effects: new Map([[node.id, thunk]]),
        contributions: EMPTY_CONTRIBS,
      };
    }

    case 'Contribute': {
      const ownerName = `contribute:${node.token.id}`;
      const thunk: Thunk = () => {
        if (memo.has(node.id)) {
          return memo.get(node.id);
        }

        const cycleIndex = ctx.stack.findIndex(entry => entry.id === node.id);

        if (cycleIndex !== -1) {
          throw new CircularDependencyError([...ctx.stack.slice(cycleIndex).map(entry => entry.token), node.token]);
        }

        const frame: StackEntry = {
          id: node.id,
          token: node.token,
          depInstances: null,
          depNames: null,
        };

        ctx.stack.push(frame);

        try {
          const t0 = nowMs();
          const item = node.build({
            scope: ctx.scope,
            resolve: makeDepResolver(env, ownerName, frame),
          });

          const constructMs = nowMs() - t0;
          memo.set(node.id, item);

          if (item !== null && (typeof item === 'object' || typeof item === 'function') && !ctx.seenInstances.has(item)) {
            ctx.seenInstances.add(item);

            if (isLifecycleService(item) || isDisposableLike(item)) {
              const stage: LifecycleStage = isLifecycleService(item) && item.lifecycleStage === 'preload' ? 'preload' : 'main';

              ctx.records.push({
                name: ownerName,
                instance: item,
                stage,
                depInstances: frame.depInstances ?? EMPTY_UNKNOWN_ARRAY,
                depNames: frame.depNames ?? EMPTY_STRING_ARRAY,
                overridden: isOverriddenBranch,
                timings: { constructMs },
              });
            }

            if (ctx.autoDispose && isDisposableLike(item)) {
              ctx.scope.onDispose(() => item.dispose());
            }
          }

          return item;
        } finally {
          ctx.stack.pop();
        }
      };

      return {
        services: EMPTY_SERVICES,
        effects: EMPTY_EFFECTS,
        contributions: new Map([[node.token, new Map([[node.id, thunk]])]]),
      };
    }

    case 'Merge': {
      const left = compileNode(node.left, env, activeOverrides, memo, ctx, isOverriddenBranch);
      const right = compileNode(node.right, env, activeOverrides, memo, ctx, isOverriddenBranch);

      const services = new Map(left.services);

      for (const [k, v] of right.services) {
        services.set(k, v);
      }

      const effects = new Map(left.effects);

      for (const [k, v] of right.effects) {
        effects.set(k, v);
      }

      return {
        services,
        effects,
        contributions: mergeContributions(left.contributions, right.contributions),
      };
    }

    case 'Wire': {
      const combinedServices = new Map<AnyServiceId, Thunk>();
      const combinedEffects = new Map<symbol, Thunk>();
      const combinedContributions = new Map<AnyMultiServiceTag, Map<symbol, Thunk>>();

      const wireEnv: EnvResolver = {
        resolveSingle: token => activeOverrides.get(token) ?? combinedServices.get(token) ?? env.resolveSingle(token),
        resolveMulti: token => {
          const fromParent = env.resolveMulti(token);
          const localBucket = combinedContributions.get(token);

          if (localBucket === undefined) {
            return fromParent;
          }

          return [...fromParent, ...localBucket.values()];
        },
      };

      for (const child of node.layers) {
        if (child._tag === 'Single') {
          combinedServices.set(child.token, createSingleThunk(child, wireEnv, memo, ctx, isOverriddenBranch));
          continue;
        }

        const compiled = compileNode(child, wireEnv, activeOverrides, memo, ctx, isOverriddenBranch);

        for (const [k, v] of compiled.services) {
          combinedServices.set(k, v);
        }

        for (const [k, v] of compiled.effects) {
          combinedEffects.set(k, v);
        }

        for (const [token, map] of compiled.contributions) {
          let bucket = combinedContributions.get(token);

          if (bucket === undefined) {
            bucket = new Map();
            combinedContributions.set(token, bucket);
          }

          for (const [id, thunk] of map) {
            bucket.set(id, thunk);
          }
        }
      }

      return {
        services: combinedServices,
        effects: combinedEffects,
        contributions: combinedContributions,
      };
    }

    case 'Provide': {
      const provider = compileNode(node.provider, env, activeOverrides, memo, ctx, isOverriddenBranch);
      const targetEnv: EnvResolver = {
        resolveSingle: token => activeOverrides.get(token) ?? provider.services.get(token) ?? env.resolveSingle(token),
        resolveMulti: token => {
          const fromEnv = env.resolveMulti(token);
          const fromProvider = provider.contributions.get(token);

          if (fromProvider === undefined) {
            return fromEnv;
          }

          return [...fromEnv, ...fromProvider.values()];
        },
      };

      const target = compileNode(node.target, targetEnv, activeOverrides, memo, ctx, isOverriddenBranch);

      const effects = new Map(provider.effects);

      for (const [k, v] of target.effects) {
        effects.set(k, v);
      }

      if (node.mergeOutput) {
        const services = new Map(provider.services);

        for (const [k, v] of target.services) {
          services.set(k, v);
        }

        return {
          services,
          effects,
          contributions: mergeContributions(provider.contributions, target.contributions),
        };
      }

      return {
        services: target.services,
        effects,
        contributions: target.contributions,
      };
    }

    case 'Override': {
      let baseCompiled: CompiledLayer = {
        services: new Map(),
        effects: new Map(),
        contributions: new Map(),
      };

      const overrideTokens = collectProvidedTokens(node.overrides);

      const overrideEnv: EnvResolver = {
        resolveSingle: token => {
          if (!overrideTokens.has(token)) {
            const outer = activeOverrides.get(token);

            if (outer !== undefined) {
              return outer;
            }
          }

          const fromBase = baseCompiled.services.get(token);

          if (fromBase !== undefined) {
            return fromBase;
          }

          return env.resolveSingle(token);
        },
        resolveMulti: token => {
          const fromEnv = env.resolveMulti(token);
          const fromBase = baseCompiled.contributions.get(token);

          if (fromBase === undefined) {
            return fromEnv;
          }

          return [...fromEnv, ...fromBase.values()];
        },
      };

      const overrideCompiled = compileNode(node.overrides, overrideEnv, activeOverrides, memo, ctx, true);

      const nextOverrides = new Map<AnyServiceId, Thunk>(overrideCompiled.services);

      for (const [k, v] of activeOverrides) {
        nextOverrides.set(k, v);
      }

      const baseEnv: EnvResolver = {
        resolveSingle: token => nextOverrides.get(token) ?? env.resolveSingle(token),
        resolveMulti: token => {
          const fromEnv = env.resolveMulti(token);
          const fromOverrides = overrideCompiled.contributions.get(token);

          if (fromOverrides === undefined) {
            return fromEnv;
          }

          return [...fromEnv, ...fromOverrides.values()];
        },
      };

      baseCompiled = compileNode(node.base, baseEnv, nextOverrides, memo, ctx, isOverriddenBranch);

      const services = new Map(baseCompiled.services);

      for (const [k, v] of overrideCompiled.services) {
        services.set(k, v);
      }

      const effects = new Map(baseCompiled.effects);

      for (const [k, v] of overrideCompiled.effects) {
        effects.set(k, v);
      }

      return {
        services,
        effects,
        contributions: mergeContributions(baseCompiled.contributions, overrideCompiled.contributions),
      };
    }

    case 'Fresh': {
      const freshMemo = new Map<symbol, unknown>();
      return compileNode(node.inner, env, activeOverrides, freshMemo, ctx, isOverriddenBranch);
    }
  }
}
