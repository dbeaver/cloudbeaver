/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { buildTarget, nowMs, trackInstance, type IBuildState, type IEnvResolver, type IInstanceRecord } from './build.js';
import { compileLayer, type ICompiledLayer, type SingleNode } from './compiler.js';
import { ContainerDisposedError, DIError, ServiceNotFoundError } from './errors.js';
import { LayerNodeSymbol, type Layer } from './layer.js';
import { Bootstrap, isLifecycleService, isPromiseLike, type LifecycleStage, type LifecycleStatus } from './lifecycle.js';
import { asyncDisposeSymbol, disposeSymbol, Scope } from './scope.js';
import {
  formatServiceId,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type MultiServiceItem,
  type ServiceId,
  type ServiceKey,
  type ServiceType,
} from './service.js';

declare const ContainerProvidedBrand: unique symbol;

export type LoadStrategy = 'dag' | 'sequential' | 'parallel';

export interface IContainerOptions {
  /**
   * Build services on first `get()` instead of when the container is created.
   * @default false
   */
  readonly lazy?: boolean;
  /**
   * Call `dispose()` of every built service when the container is disposed, in reverse build order.
   * @default true
   */
  readonly autoDispose?: boolean;
}

export type ContainerOptions = IContainerOptions;

export interface IStartOptions {
  /**
   * How `load()` hooks run within a stage:
   * - `'dag'`: each `load()` starts once the `load()` of its direct dependencies has finished;
   * - `'sequential'`: one by one, in build order;
   * - `'parallel'`: all at once.
   * @default 'dag'
   */
  readonly loadStrategy?: LoadStrategy;
  /**
   * Dispose the container if a lifecycle hook throws.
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

interface IRuntimeState extends IBuildState {
  readonly compiled: ICompiledLayer;
  /** Built singletons and scoped services, by token. */
  readonly resolved: Map<AnyServiceId, unknown>;
  totalConstructMs: number;
}

const CONTAINER_CONTRIBUTIONS = Symbol('container contributions');

type LifecycleHook = 'register' | 'load' | 'start';

/**
 * Builds services from a `Layer`, runs their lifecycle hooks and disposes them.
 */
export class Container<in RProvided = never> {
  declare readonly [ContainerProvidedBrand]: (provided: RProvided) => void;

  private readonly lifecycleListeners = new Set<() => void>();

  private state!: IRuntimeState;
  private status: LifecycleStatus = 'idle';
  private error: unknown = undefined;
  private startPromise: Promise<this> | null = null;
  private totalStartMs: number | undefined = undefined;
  private _generation = 0;

  /** @internal */
  constructor(
    private readonly sourceLayer: Layer<never, any>,
    private readonly parent?: Container<any>,
    private readonly options?: IContainerOptions,
  ) {
    this.initializeRuntimeState();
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
   * Increases on every `restart()` and `rehydrate()`, when all services are rebuilt.
   */
  get generation(): number {
    return this._generation;
  }

  /**
   * Calls `listener` when the lifecycle status or the generation changes.
   */
  subscribeLifecycle(listener: () => void): () => void {
    this.lifecycleListeners.add(listener);
    return () => {
      this.lifecycleListeners.delete(listener);
    };
  }

  // Lifecycle

  /**
   * Runs `register()` of all services, preload stage first, without awaiting anything.
   * Throws `DIError` if a `register()` is async.
   */
  registerSync(): this {
    if (this.isDisposed) {
      throw new ContainerDisposedError('register services');
    }

    if (this.status !== 'idle') {
      return this;
    }

    constructEagerServices(this.state);
    this.setStatus('registering');

    try {
      for (const record of [...this.recordsOf('preload'), ...this.recordsOf('main')]) {
        const register = getHook(record, 'register');

        if (register !== undefined && isPromiseLike(register(this.state.scope))) {
          throw new DIError('registerSync() encountered an async register() hook. Use `await container.start()` instead.');
        }

        record.registered = true;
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
   * Runs one stage. `App` uses it to run its own handlers between the preload and main stages.
   */
  async startStage(stage: LifecycleStage, options?: IStartOptions): Promise<this> {
    if (this.isDisposed) {
      throw new ContainerDisposedError('start container');
    }

    const scope = this.state.scope;
    const startedAt = nowMs();

    try {
      constructEagerServices(this.state);
      await this.runStage(stage, options?.loadStrategy ?? 'dag', scope);

      if (!scope.isDisposed && stage === 'main') {
        this.totalStartMs = (this.totalStartMs ?? 0) + (nowMs() - startedAt);
        this.setStatus('ready');
      } else if (!scope.isDisposed && stage === 'preload') {
        this.totalStartMs = nowMs() - startedAt;
      }

      return this;
    } catch (err) {
      return this.failStart(err, scope, options);
    }
  }

  /**
   * Runs the preload stage, then the main stage. Each stage calls `register()`, then `load()`, then `start()`.
   *
   * Repeated calls return the same promise. If a hook throws, the container is disposed
   * unless `disposeOnError` is `false`.
   */
  start(options?: IStartOptions): Promise<this> {
    if (this.isDisposed) {
      return Promise.reject(new ContainerDisposedError('start container'));
    }

    if (this.status === 'ready') {
      return Promise.resolve(this);
    }

    this.startPromise ??= this.runStart(options);

    return this.startPromise;
  }

  /**
   * Disposes all services, builds them again from the same layer, and starts the container.
   */
  async restart(options?: IStartOptions): Promise<this> {
    this.startPromise = null;

    if (!this.isDisposed) {
      await this.state.scope.disposeAsync();
    }

    this.resetState();

    return this.start(options);
  }

  /**
   * Synchronous `restart()` without starting. `<ServiceProvider>` uses it to recover
   * after the simulated unmount of React StrictMode.
   */
  rehydrate(): this {
    if (!this.isDisposed) {
      this.state.scope.dispose();
    }

    this.resetState();

    return this;
  }

  // Resolution

  /**
   * Returns a service of this container or its parents.
   * Only accepts services that the container's type says it provides.
   */
  get<S extends AnyServiceId>(service: [ServiceKey<S>] extends [RProvided] ? S : never): ServiceType<S> {
    return this.resolveToken(service, true) as ServiceType<S>;
  }

  /**
   * `get()` without the compile-time check.
   */
  getUnsafe<T>(service: ServiceId<T>): T {
    return this.resolveToken(service, true) as T;
  }

  /**
   * Returns `undefined` instead of throwing when the service is not provided.
   */
  tryGet<T>(service: ServiceId<T>): T | undefined {
    return this.resolveToken(service, false) as T | undefined;
  }

  /**
   * Returns all items contributed to `multiService` in this container and its parents, parents first.
   */
  getAll<M extends AnyMultiServiceTag>(multiService: M): readonly MultiServiceItem<M>[] {
    if (this.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    const items: MultiServiceItem<M>[] = [];

    if (this.parent !== undefined) {
      items.push(...this.parent.getAll(multiService));
    }

    for (const thunk of this.state.compiled.contributions.get(multiService)?.values() ?? []) {
      items.push(thunk() as MultiServiceItem<M>);
    }

    return Object.freeze(items);
  }

  has(service: AnyServiceId): boolean {
    if (service === Container || this.state.compiled.services.has(service)) {
      return true;
    }

    return this.parent?.has(service) ?? false;
  }

  /**
   * Creates a container with the services of `childLayer` on top of this one.
   *
   * - `childLayer` can depend on services of this container.
   * - Its services replace this container's services of the same token, for the child only.
   * - The child has its own scope and lifecycle: starting or disposing it doesn't affect this container.
   * - Scoped services of this container get a separate instance in each child.
   */
  createChild<ROutChild, RInChild extends RProvided>(
    childLayer: Layer<ROutChild, RInChild>,
    options?: IContainerOptions,
  ): Container<RProvided | ROutChild> {
    return new Container<RProvided | ROutChild>(childLayer, this, options);
  }

  /**
   * `createChild()` without the compile-time check of the child's dependencies.
   */
  createChildUnsafe<ROutChild>(childLayer: Layer<ROutChild, any>, options?: IContainerOptions): Container<RProvided | ROutChild> {
    return new Container<RProvided | ROutChild>(childLayer, this, options);
  }

  /** @internal */
  findScopedNode(service: AnyServiceId): SingleNode | undefined {
    const local = this.state.compiled.services.get(service);

    if (local !== undefined) {
      return local.lifetime === 'scoped' ? local.scopedNode : undefined;
    }

    return this.parent?.findScopedNode(service);
  }

  // Inspection and disposal

  /**
   * Returns the built services with their dependencies and hook timings. See `formatInspection()`.
   */
  inspect(): IContainerInspection {
    const multiServices: Record<string, number> = {};

    for (const [token, items] of this.state.compiled.contributions) {
      multiServices[token.id] = items.size;
    }

    return {
      status: this.status,
      generation: this._generation,
      totalConstructMs: this.state.totalConstructMs,
      totalStartMs: this.totalStartMs,
      services: this.state.records.map(record => ({
        name: record.name,
        stage: record.stage,
        dependencies: record.depNames,
        overridden: record.overridden,
        timings: { ...record.timings },
      })),
      multiServices,
    };
  }

  /**
   * Runs the scope's disposers, including `dispose()` of built services, in reverse order.
   */
  dispose(): void {
    if (this.isDisposed) {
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
   * Like `dispose()`, but waits for async disposers.
   */
  async disposeAsync(): Promise<void> {
    if (this.isDisposed) {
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

  // Private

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

  private recordsOf(stage: LifecycleStage): IInstanceRecord[] {
    return this.state.records.filter(record => record.stage === stage);
  }

  private async runStart(options: IStartOptions | undefined): Promise<this> {
    const scope = this.state.scope;
    const loadStrategy = options?.loadStrategy ?? 'dag';
    const startedAt = nowMs();

    try {
      constructEagerServices(this.state);

      for (const stage of ['preload', 'main'] as const) {
        await this.runStage(stage, loadStrategy, scope);

        if (scope.isDisposed) {
          return this;
        }
      }

      this.totalStartMs = nowMs() - startedAt;
      this.setStatus('ready');

      return this;
    } catch (err) {
      return this.failStart(err, scope, options);
    }
  }

  /**
   * Runs `register()`, `load()` and `start()` for one stage. Stops when `scope` is disposed,
   * which happens when the container is disposed or restarted during startup.
   * The preload stage only reports `'preloading'`; the main stage reports each step.
   */
  private async runStage(stage: LifecycleStage, loadStrategy: LoadStrategy, scope: Scope): Promise<void> {
    const records = this.recordsOf(stage);

    if (records.length === 0) {
      return;
    }

    const reportMain = (status: LifecycleStatus) => {
      if (stage === 'main') {
        this.setStatus(status);
      }
    };

    if (stage === 'preload') {
      this.setStatus('preloading');
    }

    const pending = records.filter(record => !record.registered);

    if (pending.length > 0) {
      reportMain('registering');

      for (const record of pending) {
        if (scope.isDisposed) {
          return;
        }

        const result = getHook(record, 'register')?.(scope);

        if (isPromiseLike(result)) {
          await result;
        }

        record.registered = true;
      }

      if (scope.isDisposed) {
        return;
      }

      reportMain('registered');
    }

    reportMain('loading');
    await runLoadHooks(records, loadStrategy, scope);

    if (scope.isDisposed) {
      return;
    }

    // `Bootstrap` subclasses can have a `start()` method of their own (for example `RouterService`),
    // so only other lifecycle services, such as `Layer.effect()`, get the start hook.
    const startable = records.filter(record => !(record.instance instanceof Bootstrap) && getHook(record, 'start') !== undefined);

    if (startable.length === 0) {
      return;
    }

    reportMain('starting');

    for (const record of startable) {
      if (scope.isDisposed) {
        return;
      }

      await getHook(record, 'start')?.(scope);
    }
  }

  private async failStart(error: unknown, scope: Scope, options: IStartOptions | undefined): Promise<never> {
    this.error = error;
    this.startPromise = null;
    this.setStatus('failed');

    if (options?.disposeOnError !== false && !scope.isDisposed) {
      try {
        await scope.disposeAsync();
      } catch {
        // Report the startup error, not the error of the cleanup after it.
      }
    }

    throw error;
  }

  private resetState(): void {
    this.initializeRuntimeState();
    this._generation += 1;
    this.error = undefined;
    this.totalStartMs = undefined;
    this.startPromise = null;
    this.status = 'idle';
    this.notifyListeners();
  }

  private resolveToken(service: AnyServiceId, throwIfMissing: boolean): unknown {
    if (this.isDisposed) {
      throw new ContainerDisposedError('resolve services');
    }

    if (service === Container) {
      return this;
    }

    if (this.state.resolved.has(service)) {
      return this.state.resolved.get(service);
    }

    const binding = this.state.compiled.services.get(service);

    if (binding !== undefined) {
      switch (binding.lifetime) {
        case 'transient':
          return binding.thunk();
        case 'scoped':
          return this.buildScoped(binding.scopedNode!);
        case 'singleton': {
          const value = binding.thunk();
          this.state.resolved.set(service, value);

          return value;
        }
      }
    }

    // A scoped service declared by a parent is built in this container.
    const scopedNode = this.parent?.findScopedNode(service);

    if (scopedNode !== undefined) {
      return this.buildScoped(scopedNode);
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
   * Builds a scoped service once per container. Its dependencies come from this container,
   * so it sees services that a child container replaced.
   */
  private buildScoped(node: SingleNode): unknown {
    if (this.state.resolved.has(node.token)) {
      return this.state.resolved.get(node.token);
    }

    const env: IEnvResolver = {
      resolveSingle: token => {
        if (token === Container) {
          return () => this;
        }

        return this.has(token) ? () => this.getUnsafe(token) : undefined;
      },
      resolveMulti: token => new Map([[CONTAINER_CONTRIBUTIONS, () => this.getAll(token)]]),
    };

    const name = formatServiceId(node.token);
    const built = buildTarget(this.state, { id: node.id, token: node.token, name, build: node.build }, env);

    this.state.resolved.set(node.token, built.instance);
    trackInstance(this.state, built, { name, overridden: false });

    return built.instance;
  }

  private initializeRuntimeState(): void {
    const parent = this.parent;
    const buildState: IBuildState = {
      scope: new Scope(),
      stack: [],
      records: [],
      seenInstances: new Set(),
      autoDispose: this.options?.autoDispose ?? true,
    };

    const parentEnv: IEnvResolver = {
      resolveSingle: token => {
        if (token === Container) {
          return () => this;
        }

        if (parent === undefined || !parent.has(token)) {
          return undefined;
        }

        // A parent's scoped service gets its own instance in this container.
        return parent.findScopedNode(token) !== undefined ? () => this.getUnsafe(token) : () => parent.getUnsafe(token);
      },
      resolveMulti: token => (parent === undefined ? new Map() : new Map([[CONTAINER_CONTRIBUTIONS, () => parent.getAll(token)]])),
    };

    const startedAt = nowMs();
    const compiled = compileLayer(this.sourceLayer[LayerNodeSymbol], parentEnv, {
      ...buildState,
      resolveScoped: token => this.getUnsafe(token),
    });

    const state: IRuntimeState = { ...buildState, compiled, resolved: new Map(), totalConstructMs: 0 };
    // Eager constructors can re-enter this container to resolve scoped dependencies.
    this.state = state;

    if (!this.options?.lazy) {
      try {
        constructEagerServices(state);
      } catch (error) {
        try {
          state.scope.dispose();
        } catch {
          // Report the build error, not the error of the cleanup after it.
        }

        throw error;
      }
    }

    state.totalConstructMs = nowMs() - startedAt;
  }
}

/**
 * Creates a container from a layer. Only compiles when the layer has no unmet dependencies.
 */
export function createContainer<ROut>(layer: Layer<ROut, never>, options?: IContainerOptions): Container<ROut> {
  return new Container<ROut>(layer, undefined, options);
}

/**
 * Creates a container and runs `start()`.
 */
export function startContainer<ROut>(layer: Layer<ROut, never>, options?: IContainerOptions & IStartOptions): Promise<Container<ROut>> {
  return createContainer(layer, options).start(options);
}

/** Builds every non-lazy singleton, effect and contribution that is not built yet. */
function constructEagerServices(state: IRuntimeState): void {
  for (const [token, binding] of state.compiled.services) {
    if (binding.lifetime === 'singleton' && !binding.lazy && !state.resolved.has(token)) {
      state.resolved.set(token, binding.thunk());
    }
  }

  for (const thunk of state.compiled.effects.values()) {
    thunk();
  }

  for (const items of state.compiled.contributions.values()) {
    for (const thunk of items.values()) {
      thunk();
    }
  }
}

const TIMING_KEY = { register: 'registerMs', load: 'loadMs', start: 'startMs' } as const;

/**
 * Returns the service's lifecycle hook, wrapped to store its duration in `record.timings`.
 * The wrapper returns the hook's own result: a synchronous hook stays synchronous, and awaiting
 * an async one takes no extra microtask, so dependents start `load()` as soon as possible.
 */
function getHook(record: IInstanceRecord, hook: LifecycleHook): ((scope: Scope) => void | PromiseLike<void>) | undefined {
  const { instance } = record;

  if (!isLifecycleService(instance) || typeof instance[hook] !== 'function') {
    return undefined;
  }

  return scope => {
    const startedAt = nowMs();
    const saveTiming = () => {
      record.timings[TIMING_KEY[hook]] = nowMs() - startedAt;
    };

    const result = instance[hook]!(scope);

    if (isPromiseLike(result)) {
      // The caller awaits `result` and handles its rejection.
      result.then(saveTiming, () => {});
    } else {
      saveTiming();
    }

    return result;
  };
}

async function runLoadHooks(records: readonly IInstanceRecord[], strategy: LoadStrategy, scope: Scope): Promise<void> {
  switch (strategy) {
    case 'sequential':
      for (const record of records) {
        if (scope.isDisposed) {
          return;
        }

        const load = getHook(record, 'load');

        if (load !== undefined) {
          await load(scope);
        }
      }

      return;

    case 'parallel':
      await Promise.all(records.map(record => (scope.isDisposed ? undefined : getHook(record, 'load')?.(scope))));
      return;

    case 'dag':
      await loadInDependencyOrder(records, scope);
      return;
  }
}

/**
 * Starts each `load()` once the `load()` of its direct dependencies in the same stage has finished,
 * so independent services load in parallel.
 */
async function loadInDependencyOrder(records: readonly IInstanceRecord[], scope: Scope): Promise<void> {
  const recordByInstance = new Map(records.map(record => [record.instance, record]));
  const loads = new Map<IInstanceRecord, Promise<void>>();

  const loadAfterDeps = (record: IInstanceRecord): Promise<void> => {
    let promise = loads.get(record);

    if (promise === undefined) {
      promise = (async () => {
        const deps = record.depInstances
          .map(instance => recordByInstance.get(instance))
          .filter((dep): dep is IInstanceRecord => dep !== undefined && dep !== record);

        if (deps.length > 0) {
          await Promise.all(deps.map(loadAfterDeps));
        }

        const load = getHook(record, 'load');

        if (load !== undefined && !scope.isDisposed) {
          await load(scope);
        }
      })();

      loads.set(record, promise);
    }

    return promise;
  };

  await Promise.all(records.map(loadAfterDeps));
}
