/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInBuildContext } from './context.js';
import { CircularDependencyError, ContainerDisposedError, DIError, ServiceNotFoundError } from './errors.js';
import { Layer, LayerNodeSymbol, type LayerNode, type ServiceLifetime } from './layer.js';
import {
  Bootstrap,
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
type SingleNode = Extract<LayerNode, { _tag: 'Single' }>;
type SingleResolver = (token: AnyServiceId) => Thunk | undefined;
type MultiResolver = (token: AnyMultiServiceTag) => readonly Thunk[];

interface IEnvResolver {
  readonly resolveSingle: SingleResolver;
  readonly resolveMulti: MultiResolver;
}

interface IServiceBinding {
  readonly lifetime: ServiceLifetime;
  readonly lazy: boolean;
  readonly thunk: Thunk;
  readonly scopedNode?: SingleNode;
}

interface ICompiledLayer {
  readonly services: ReadonlyMap<AnyServiceId, IServiceBinding>;
  readonly effects: ReadonlyMap<symbol, Thunk>;
  readonly contributions: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>>;
}

interface IStackEntry {
  readonly id: symbol;
  readonly token: AnyServiceId | AnyMultiServiceTag;
  depInstances: unknown[] | null;
  depNames: string[] | null;
}

const EMPTY_SERVICES: ReadonlyMap<AnyServiceId, IServiceBinding> = new Map();
const EMPTY_EFFECTS: ReadonlyMap<symbol, Thunk> = new Map();
const EMPTY_CONTRIBS: ReadonlyMap<AnyMultiServiceTag, Map<symbol, Thunk>> = new Map();
const EMPTY_UNKNOWN_ARRAY: readonly unknown[] = Object.freeze([]);
const EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);

interface IInstanceRecord {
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

export interface IContainerOptions {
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

export type ContainerOptions = IContainerOptions;

export interface IStartOptions {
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

export type StartOptions = IStartOptions;

export interface IServiceInspection {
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

export type ServiceInspection = IServiceInspection;

export interface IContainerInspection {
  readonly status: LifecycleStatus;
  readonly generation: number;
  readonly totalConstructMs: number;
  readonly totalStartMs?: number;
  readonly services: readonly IServiceInspection[];
  readonly multiServices: Readonly<Record<string, number>>;
}

export type ContainerInspection = IContainerInspection;

interface IRuntimeState {
  readonly compiled: ICompiledLayer;
  readonly resolved: Map<AnyServiceId, unknown>;
  readonly scope: Scope;
  readonly records: IInstanceRecord[];
  readonly stack: IStackEntry[];
  readonly seenInstances: Set<unknown>;
  readonly autoDispose: boolean;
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
  private readonly containerOptions: IContainerOptions | undefined;
  private readonly lifecycleListeners = new Set<() => void>();

  private state: IRuntimeState;
  private status: LifecycleStatus = 'idle';
  private error: unknown = undefined;
  private startPromise: Promise<this> | null = null;
  private totalStartMs: number | undefined = undefined;
  private _generation = 0;

  /** @internal */
  constructor(sourceLayer: Layer<never, any>, parent?: Container<any>, options?: IContainerOptions) {
    this.sourceLayer = sourceLayer;
    this.parent = parent;
    this.containerOptions = options;
    this.state = buildRuntimeState(this, sourceLayer, parent, options);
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
    for (const [token, binding] of this.state.compiled.services) {
      if (binding.lifetime === 'singleton' && !binding.lazy && !this.state.resolved.has(token)) {
        this.state.resolved.set(token, binding.thunk());
      }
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

  private async runStageInternal(
    stage: LifecycleStage,
    loadStrategy: LoadStrategy,
    alreadyRegistered: boolean,
    capturedScope: Scope,
  ): Promise<void> {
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
      const recordByInstance = new Map<unknown, IInstanceRecord>();

      for (const record of stageRecords) {
        recordByInstance.set(record.instance, record);
      }

      const loadPromises = new Map<unknown, Promise<void>>();
      const runLoad = (record: IInstanceRecord): Promise<void> => {
        const existing = loadPromises.get(record.instance);

        if (existing !== undefined) {
          return existing;
        }

        const promise = (async () => {
          const depRecords: IInstanceRecord[] = [];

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

    // Phase 3: optional start(scope) for non-Bootstrap lifecycle services (e.g. Layer.effect({ start }))
    const startables = stageRecords.filter(
      r => isLifecycleService(r.instance) && !(r.instance instanceof Bootstrap) && typeof r.instance.start === 'function',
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
  }

  /**
   * Runs a single lifecycle stage (`'preload'` or `'main'`) on this container.
   * Useful for orchestrators (such as `App`) that execute hooks between preload and main stages.
   */
  async startStage(stage: LifecycleStage, options?: IStartOptions): Promise<this> {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('start container');
    }

    const loadStrategy: LoadStrategy = options?.loadStrategy ?? 'dag';
    const capturedScope = this.state.scope;
    const startTime = nowMs();

    try {
      this.ensureAllConstructed();
      await this.runStageInternal(stage, loadStrategy, false, capturedScope);

      if (!capturedScope.isDisposed && stage === 'main') {
        this.totalStartMs = (this.totalStartMs ?? 0) + (nowMs() - startTime);
        this.setStatus('ready');
      } else if (!capturedScope.isDisposed && stage === 'preload') {
        this.totalStartMs = nowMs() - startTime;
      }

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
  }

  /**
   * Runs the full 2-stage lifecycle (`preload` -> `main`):
   * Within each stage: `register(scope)` (topological) -> `load(scope)` (DAG-parallel by default) -> `start(scope)`.
   *
   * Idempotent: repeated calls return the same startup promise / resolved container.
   * On failure, automatically rolls back acquired resources (unless `{ disposeOnError: false }`).
   */
  start(options?: IStartOptions): Promise<this> {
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

    const run = async (): Promise<this> => {
      const startTime = nowMs();
      const alreadyRegistered = this.status === 'registered';

      try {
        this.ensureAllConstructed();

        await this.runStageInternal('preload', loadStrategy, alreadyRegistered, capturedScope);

        if (capturedScope.isDisposed) {
          return this;
        }

        await this.runStageInternal('main', loadStrategy, alreadyRegistered, capturedScope);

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

    this.state = buildRuntimeState(this, this.sourceLayer, this.parent, this.containerOptions);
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
  async restart(options?: IStartOptions): Promise<this> {
    const oldScope = this.state.scope;
    this.startPromise = null;

    if (!oldScope.isDisposed) {
      await oldScope.disposeAsync();
    }

    this.state = buildRuntimeState(this, this.sourceLayer, this.parent, this.containerOptions);
    this._generation += 1;
    this.error = undefined;
    this.totalStartMs = undefined;
    this.status = 'idle';
    this.notifyListeners();

    return this.start(options);
  }

  /** @internal */
  findScopedNode(service: AnyServiceId): SingleNode | undefined {
    const local = this.state.compiled.services.get(service);

    if (local !== undefined) {
      return local.lifetime === 'scoped' ? local.scopedNode : undefined;
    }

    return this.parent?.findScopedNode(service);
  }

  private instantiateScoped(node: SingleNode): unknown {
    const cached = this.state.resolved.get(node.token);

    if (cached !== undefined || this.state.resolved.has(node.token)) {
      return cached;
    }

    const cycleIndex = this.state.stack.findIndex(entry => entry.id === node.id);

    if (cycleIndex !== -1) {
      throw new CircularDependencyError([...this.state.stack.slice(cycleIndex).map(entry => entry.token), node.token]);
    }

    const ownerName = formatServiceId(node.token);
    const frame: IStackEntry = {
      id: node.id,
      token: node.token,
      depInstances: null,
      depNames: null,
    };

    const scopedEnv: IEnvResolver = {
      resolveSingle: token => {
        if (token === Container) {
          return () => this;
        }

        if (this.has(token)) {
          return () => this.getUnsafe(token);
        }

        return undefined;
      },
      resolveMulti: token => [() => this.getAll(token)],
    };

    this.state.stack.push(frame);

    try {
      const t0 = nowMs();
      const buildCtx = {
        scope: this.state.scope,
        resolve: makeDepResolver(scopedEnv, ownerName, frame),
      };
      const instance = runInBuildContext(buildCtx, () => node.build(buildCtx));

      const constructMs = nowMs() - t0;

      this.state.resolved.set(node.token, instance);

      if (instance !== null && (typeof instance === 'object' || typeof instance === 'function') && !this.state.seenInstances.has(instance)) {
        this.state.seenInstances.add(instance);
        const stage: LifecycleStage = isLifecycleService(instance) && instance.lifecycleStage === 'preload' ? 'preload' : 'main';

        this.state.records.push({
          name: ownerName,
          instance,
          stage,
          depInstances: frame.depInstances ?? EMPTY_UNKNOWN_ARRAY,
          depNames: frame.depNames ?? EMPTY_STRING_ARRAY,
          overridden: false,
          timings: { constructMs },
        });

        if (this.state.autoDispose && isDisposableLike(instance)) {
          this.state.scope.onDispose(() => instance.dispose());
        }
      }

      return instance;
    } finally {
      this.state.stack.pop();
    }
  }

  private resolveToken(service: AnyServiceId, throwIfMissing: boolean): unknown {
    if (this.state.scope.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    if (service === Container) {
      return this;
    }

    const cached = this.state.resolved.get(service);

    if (cached !== undefined || this.state.resolved.has(service)) {
      return cached;
    }

    const binding = this.state.compiled.services.get(service);

    if (binding !== undefined) {
      if (binding.lifetime === 'transient') {
        return binding.thunk();
      }

      if (binding.lifetime === 'scoped') {
        return this.instantiateScoped(binding.scopedNode!);
      }

      const value = binding.thunk();
      this.state.resolved.set(service, value);

      return value;
    }

    const scopedNode = this.parent?.findScopedNode(service);

    if (scopedNode !== undefined) {
      return this.instantiateScoped(scopedNode);
    }

    if (this.parent !== undefined) {
      return throwIfMissing ? this.parent.getUnsafe(service) : this.parent.tryGet(service);
    }

    if (throwIfMissing) {
      throw new ServiceNotFoundError(service);
    }

    return undefined;
  }

  /**
   * Resolves a service from this container (or its parent chain).
   * Compile-time checked against `RProvided`!
   */
  get<S extends AnyServiceId>(service: [ServiceKey<S>] extends [RProvided] ? S : never): ServiceType<S> {
    return this.resolveToken(service, true) as ServiceType<S>;
  }

  /**
   * Untyped runtime lookup (used internally by React hooks and dynamic lookups).
   */
  getUnsafe<T>(service: ServiceId<T>): T {
    return this.resolveToken(service, true) as T;
  }

  /**
   * Resolves a service if provided, or returns `undefined` if not present.
   */
  tryGet<T>(service: ServiceId<T>): T | undefined {
    return this.resolveToken(service, false) as T | undefined;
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
    if (service === Container) {
      return true;
    }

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
    options?: IContainerOptions,
  ): Container<RProvided | ROutChild> {
    return buildContainer<RProvided | ROutChild>(childLayer, this, options);
  }

  /**
   * Runtime version of `createChild` without compile-time `RIn` check
   * (useful for nested React `<ServiceProvider layer={...}>`).
   */
  createChildUnsafe<ROutChild>(
    childLayer: Layer<ROutChild, any>,
    options?: IContainerOptions,
  ): Container<RProvided | ROutChild> {
    return buildContainer<RProvided | ROutChild>(childLayer, this, options);
  }

  /**
   * Returns a deterministic snapshot of the container's dependency graph, override status,
   * multi-service contribution counts, and per-phase startup timings (useful for debugging and AI agents).
   */
  inspect(): IContainerInspection {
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
export function createContainer<ROut>(layer: Layer<ROut, never>, options?: IContainerOptions): Container<ROut> {
  return buildContainer(layer, undefined, options);
}

/**
 * Builds a `Container` from a `Layer` and immediately runs its full 2-stage DAG-parallel lifecycle
 * (`preload` -> `main`: `register()` -> `load()` -> `start()`).
 */
export function startContainer<ROut>(
  layer: Layer<ROut, never>,
  options?: IContainerOptions & IStartOptions,
): Promise<Container<ROut>> {
  const container = createContainer(layer, options);
  return container.start(options);
}

interface ICompileContext {
  readonly selfContainer: Container<any>;
  readonly scope: Scope;
  readonly stack: IStackEntry[];
  readonly records: IInstanceRecord[];
  readonly seenInstances: Set<unknown>;
  readonly autoDispose: boolean;
}

function buildContainer<ROut>(
  layer: Layer<never, any>,
  parent: Container<any> | undefined,
  options?: IContainerOptions,
): Container<ROut> {
  return new Container<ROut>(layer, parent, options);
}

function buildRuntimeState(
  selfContainer: Container<any>,
  layer: Layer<never, any>,
  parent: Container<any> | undefined,
  options?: IContainerOptions,
): IRuntimeState {
  const scope = new Scope();
  const memo = new Map<symbol, unknown>();
  const activeOverrides = new Map<AnyServiceId, IServiceBinding>();

  const ctx: ICompileContext = {
    selfContainer,
    scope,
    stack: [],
    records: [],
    seenInstances: new Set(),
    autoDispose: options?.autoDispose ?? true,
  };

  const rootEnv: IEnvResolver = {
    resolveSingle: token => {
      if (token === Container) {
        return () => selfContainer;
      }

      if (parent !== undefined && parent.has(token)) {
        if (parent.findScopedNode(token) !== undefined) {
          return () => selfContainer.getUnsafe(token);
        }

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
      for (const [token, binding] of compiled.services) {
        if (binding.lifetime === 'singleton' && !binding.lazy) {
          resolved.set(token, binding.thunk());
        }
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
    stack: ctx.stack,
    seenInstances: ctx.seenInstances,
    autoDispose: ctx.autoDispose,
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

function recordDep(frame: IStackEntry, instance: unknown, name: string): void {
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

function makeDepResolver(env: IEnvResolver, ownerName: string, currentFrame: IStackEntry): <D extends AnyDepSpec>(dep: D) => ServiceType<D> {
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

function createSingleBinding(
  node: SingleNode,
  env: IEnvResolver,
  memo: Map<symbol, unknown>,
  ctx: ICompileContext,
  isOverriddenBranch: boolean,
): IServiceBinding {
  const lifetime: ServiceLifetime = node.lifetime ?? 'singleton';
  const lazy = node.lazy ?? false;

  if (lifetime === 'transient') {
    const thunk: Thunk = () => {
      const cycleIndex = ctx.stack.findIndex(entry => entry.id === node.id);

      if (cycleIndex !== -1) {
        throw new CircularDependencyError([...ctx.stack.slice(cycleIndex).map(entry => entry.token), node.token]);
      }

      const ownerName = formatServiceId(node.token);
      const frame: IStackEntry = {
        id: node.id,
        token: node.token,
        depInstances: null,
        depNames: null,
      };

      ctx.stack.push(frame);

      try {
        const buildCtx = {
          scope: ctx.scope,
          resolve: makeDepResolver(env, ownerName, frame),
        };

        return runInBuildContext(buildCtx, () => node.build(buildCtx));
      } finally {
        ctx.stack.pop();
      }
    };

    return { lifetime, lazy: true, thunk };
  }

  if (lifetime === 'scoped') {
    return {
      lifetime,
      lazy: true,
      thunk: () => ctx.selfContainer.getUnsafe(node.token),
      scopedNode: node,
    };
  }

  const thunk: Thunk = () => {
    if (memo.has(node.id)) {
      return memo.get(node.id);
    }

    const cycleIndex = ctx.stack.findIndex(entry => entry.id === node.id);

    if (cycleIndex !== -1) {
      throw new CircularDependencyError([...ctx.stack.slice(cycleIndex).map(entry => entry.token), node.token]);
    }

    const ownerName = formatServiceId(node.token);
    const frame: IStackEntry = {
      id: node.id,
      token: node.token,
      depInstances: null,
      depNames: null,
    };

    ctx.stack.push(frame);

    try {
      const t0 = nowMs();
      const buildCtx = {
        scope: ctx.scope,
        resolve: makeDepResolver(env, ownerName, frame),
      };
      const instance = runInBuildContext(buildCtx, () => node.build(buildCtx));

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

  return { lifetime, lazy, thunk };
}

function compileNode(
  node: LayerNode,
  env: IEnvResolver,
  activeOverrides: Map<AnyServiceId, IServiceBinding>,
  memo: Map<symbol, unknown>,
  ctx: ICompileContext,
  isOverriddenBranch: boolean,
): ICompiledLayer {
  switch (node._tag) {
    case 'Empty':
      return {
        services: EMPTY_SERVICES,
        effects: EMPTY_EFFECTS,
        contributions: EMPTY_CONTRIBS,
      };

    case 'Single': {
      const binding = createSingleBinding(node, env, memo, ctx, isOverriddenBranch);

      return {
        services: new Map([[node.token, binding]]),
        effects: EMPTY_EFFECTS,
        contributions: EMPTY_CONTRIBS,
      };
    }

    case 'Effect': {
      const thunk: Thunk = () => {
        if (memo.has(node.id)) {
          return memo.get(node.id);
        }

        const frame: IStackEntry = {
          id: node.id,
          token: { id: node.name } as unknown as AnyServiceId,
          depInstances: null,
          depNames: null,
        };

        ctx.stack.push(frame);

        try {
          const t0 = nowMs();
          const buildCtx = {
            scope: ctx.scope,
            resolve: makeDepResolver(env, node.name, frame),
          };
          const lifecycle = runInBuildContext(buildCtx, () => node.build(buildCtx));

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

        const frame: IStackEntry = {
          id: node.id,
          token: node.token,
          depInstances: null,
          depNames: null,
        };

        ctx.stack.push(frame);

        try {
          const t0 = nowMs();
          const buildCtx = {
            scope: ctx.scope,
            resolve: makeDepResolver(env, ownerName, frame),
          };
          const item = runInBuildContext(buildCtx, () => node.build(buildCtx));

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
      const combinedServices = new Map<AnyServiceId, IServiceBinding>();
      const combinedEffects = new Map<symbol, Thunk>();
      const combinedContributions = new Map<AnyMultiServiceTag, Map<symbol, Thunk>>();

      const wireEnv: IEnvResolver = {
        resolveSingle: token => activeOverrides.get(token)?.thunk ?? combinedServices.get(token)?.thunk ?? env.resolveSingle(token),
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
          combinedServices.set(child.token, createSingleBinding(child, wireEnv, memo, ctx, isOverriddenBranch));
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
      const targetEnv: IEnvResolver = {
        resolveSingle: token => activeOverrides.get(token)?.thunk ?? provider.services.get(token)?.thunk ?? env.resolveSingle(token),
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
      let baseCompiled: ICompiledLayer = {
        services: new Map(),
        effects: new Map(),
        contributions: new Map(),
      };

      const overrideTokens = collectProvidedTokens(node.overrides);

      const overrideEnv: IEnvResolver = {
        resolveSingle: token => {
          if (!overrideTokens.has(token)) {
            const outer = activeOverrides.get(token);

            if (outer !== undefined) {
              return outer.thunk;
            }
          }

          const fromBase = baseCompiled.services.get(token);

          if (fromBase !== undefined) {
            return fromBase.thunk;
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

      const nextOverrides = new Map<AnyServiceId, IServiceBinding>(overrideCompiled.services);

      for (const [k, v] of activeOverrides) {
        nextOverrides.set(k, v);
      }

      const baseEnv: IEnvResolver = {
        resolveSingle: token => nextOverrides.get(token)?.thunk ?? env.resolveSingle(token),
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
