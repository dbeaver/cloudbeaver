/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { UnimplementedMockMethodError } from './errors.js';
import type { LifecycleService, LifecycleStage } from './lifecycle.js';
import type { Disposer, Scope } from './scope.js';
import {
  formatServiceId,
  type AnyDepSpec,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type Constructor,
  type DepSpecRecord,
  type DepSpecTuple,
  type DepsKeys,
  type MultiServiceItem,
  type ResolvedDeps,
  type ServiceKey,
  type ServiceType,
} from './service.js';

declare const LayerOutBrand: unique symbol;
declare const LayerInBrand: unique symbol;
export const LayerNodeSymbol: unique symbol = Symbol('LayerNode');

export interface IBuildContext {
  readonly resolve: <D extends AnyDepSpec>(dep: D) => ServiceType<D>;
  readonly scope: Scope;
}

export type BuildContext = IBuildContext;

export type ServiceLifetime = 'singleton' | 'scoped' | 'transient';

export type LayerNode =
  | { readonly _tag: 'Empty' }
  | {
      readonly _tag: 'Single';
      readonly id: symbol;
      readonly token: AnyServiceId;
      readonly lifetime?: ServiceLifetime;
      readonly lazy?: boolean;
      readonly build: (ctx: IBuildContext) => unknown;
    }
  | {
      readonly _tag: 'Effect';
      readonly id: symbol;
      readonly name: string;
      readonly stage: LifecycleStage;
      readonly build: (ctx: IBuildContext) => LifecycleService;
    }
  | {
      readonly _tag: 'Contribute';
      readonly id: symbol;
      readonly token: AnyMultiServiceTag;
      readonly build: (ctx: IBuildContext) => unknown;
    }
  | {
      readonly _tag: 'Merge';
      readonly left: LayerNode;
      readonly right: LayerNode;
    }
  | {
      readonly _tag: 'Wire';
      readonly layers: readonly LayerNode[];
    }
  | {
      readonly _tag: 'Provide';
      readonly target: LayerNode;
      readonly provider: LayerNode;
      readonly mergeOutput: boolean;
    }
  | {
      readonly _tag: 'Override';
      readonly base: LayerNode;
      readonly overrides: LayerNode;
    }
  | {
      readonly _tag: 'Fresh';
      readonly inner: LayerNode;
    };

/**
 * Supertype of all `Layer` instances.
 */
export type AnyLayer = Layer<never, any>;

/**
 * Extracts the union of provided `Service` slots from a `Layer`.
 */
export type LayerOut<L> = L extends Layer<infer ROut, any> ? ROut : never;

/**
 * Extracts the union of required `Service` slots from a `Layer`.
 */
export type LayerIn<L> = L extends Layer<any, infer RIn> ? RIn : never;

type DepsArg = readonly AnyDepSpec[] | DepSpecRecord;

/** A class that may declare its constructor dependencies in `static deps` or `static inject`. */
type ClassWithDeps = Constructor<any, any> & {
  readonly deps?: DepSpecRecord;
  readonly inject?: readonly AnyDepSpec[];
};

interface IInvalidDepsError {
  readonly __invalidDeps__: 'static deps or static inject does not match constructor parameters';
}

/**
 * `Ctor` when its `static deps` / `static inject` match its constructor (or it needs no arguments),
 * otherwise an error type, so a mismatched class fails to compile where it is registered.
 */
type AutoInjectable<Ctor extends Constructor<any, any>> = Ctor extends { readonly deps: infer D extends DepSpecRecord }
  ? ConstructorParameters<Ctor> extends [infer Param]
    ? ResolvedDeps<D> extends Param
      ? Ctor
      : IInvalidDepsError
    : IInvalidDepsError
  : Ctor extends { readonly inject: infer I extends readonly AnyDepSpec[] }
    ? I extends DepSpecTuple<ConstructorParameters<Ctor>>
      ? Ctor
      : IInvalidDepsError
    : [] extends ConstructorParameters<Ctor>
      ? Ctor
      : IInvalidDepsError;

type AutoDeps<Ctor extends Constructor<any, any>> = Ctor extends { readonly deps: infer D extends DepSpecRecord }
  ? D
  : Ctor extends { readonly inject: infer I extends readonly AnyDepSpec[] }
    ? I
    : readonly [];

type RecordDepsForCtor<Ctor extends Constructor<any, any>, Deps extends DepSpecRecord> =
  ConstructorParameters<Ctor> extends [infer Param] ? (ResolvedDeps<Deps> extends Param ? Deps : never) : never;

export interface IEffectLifecycleHooks<Deps> {
  readonly name?: string;
  readonly stage?: LifecycleStage;
  readonly register?: (deps: Deps, scope: Scope) => void | Disposer | Promise<void>;
  readonly load?: (deps: Deps, scope: Scope) => void | Disposer | Promise<void>;
  readonly start?: (deps: Deps, scope: Scope) => void | Disposer | Promise<void>;
}

export type EffectLifecycleHooks<Deps> = IEffectLifecycleHooks<Deps>;

/**
 * Properties that promises, test matchers, React and the container read on any object to probe it.
 * A mock returns `undefined` for them instead of throwing when they aren't implemented.
 */
const SAFE_MOCK_PROPS: ReadonlySet<string> = new Set([
  'then',
  'catch',
  'finally',
  'toJSON',
  '$$typeof',
  'asymmetricMatch',
  'nodeType',
  'dispose',
  'register',
  'load',
  'start',
  'lifecycleStage',
  'constructor',
  'valueOf',
  'toString',
]);

/**
 * An immutable description of how to build services. `ROut` is the services the layer provides,
 * `RIn` the services it needs from outside (`never` when it needs none).
 */
export class Layer<in ROut = never, out RIn = never> {
  declare readonly [LayerOutBrand]: (out: ROut) => void;
  declare readonly [LayerInBrand]: () => RIn;
  readonly [LayerNodeSymbol]: LayerNode;

  /** @internal */
  constructor(node: LayerNode) {
    this[LayerNodeSymbol] = node;
  }

  /**
   * Combines this layer with `other` in parallel.
   * Both layers' outputs are exposed; if both provide the same service, `other` wins.
   */
  merge<ROut2, RIn2>(other: Layer<ROut2, RIn2>): Layer<ROut | ROut2, RIn | RIn2> {
    return new Layer({
      _tag: 'Merge',
      left: this[LayerNodeSymbol],
      right: other[LayerNodeSymbol],
    });
  }

  /**
   * Feeds `provider`'s outputs into this layer's inputs.
   * Only this layer's outputs remain exposed (encapsulates `provider`).
   */
  provide<ROut2, RIn2>(provider: Layer<ROut2, RIn2>): Layer<ROut, RIn2 | Exclude<RIn, ROut2>> {
    return new Layer({
      _tag: 'Provide',
      target: this[LayerNodeSymbol],
      provider: provider[LayerNodeSymbol],
      mergeOutput: false,
    });
  }

  /**
   * Feeds `provider`'s outputs into this layer's inputs AND keeps `provider`'s outputs exposed.
   */
  provideMerge<ROut2, RIn2>(provider: Layer<ROut2, RIn2>): Layer<ROut | ROut2, RIn2 | Exclude<RIn, ROut2>> {
    return new Layer({
      _tag: 'Provide',
      target: this[LayerNodeSymbol],
      provider: provider[LayerNodeSymbol],
      mergeOutput: true,
    });
  }

  /**
   * Replaces services everywhere in this layer, including where other services of the layer depend on them.
   * A replacement can depend on services of this layer, including the service it replaces.
   */
  override<const Overrides extends readonly AnyLayer[]>(
    ...overrides: Overrides
  ): Layer<
    ROut | LayerOut<Overrides[number]>,
    Exclude<RIn, LayerOut<Overrides[number]>> | Exclude<LayerIn<Overrides[number]>, ROut | LayerOut<Overrides[number]>>
  > {
    if (overrides.length === 0) {
      return this as unknown as Layer<
        ROut | LayerOut<Overrides[number]>,
        Exclude<RIn, LayerOut<Overrides[number]>> | Exclude<LayerIn<Overrides[number]>, ROut | LayerOut<Overrides[number]>>
      >;
    }

    const combinedOverrideNode: LayerNode =
      overrides.length === 1
        ? overrides[0]![LayerNodeSymbol]
        : {
            _tag: 'Wire',
            layers: overrides.map(l => l[LayerNodeSymbol]),
          };

    return new Layer({
      _tag: 'Override',
      base: this[LayerNodeSymbol],
      overrides: combinedOverrideNode,
    });
  }

  /**
   * Builds this layer's services separately from other uses of the same layer,
   * instead of sharing one instance per layer node.
   */
  fresh(): Layer<ROut, RIn> {
    return new Layer({
      _tag: 'Fresh',
      inner: this[LayerNodeSymbol],
    });
  }

  pipe<B>(ab: (a: this) => B): B;
  pipe<B, C>(ab: (a: this) => B, bc: (b: B) => C): C;
  pipe<B, C, D>(ab: (a: this) => B, bc: (b: B) => C, cd: (c: C) => D): D;
  pipe<B, C, D, E>(ab: (a: this) => B, bc: (b: B) => C, cd: (c: C) => D, de: (d: D) => E): E;
  pipe(...fns: Array<(arg: any) => any>): unknown {
    return fns.reduce<unknown>((acc, fn) => fn(acc), this);
  }

  /**
   * Empty layer providing and requiring nothing.
   */
  static readonly empty: Layer<never, never> = new Layer({ _tag: 'Empty' });

  /**
   * Provides an existing value.
   */
  static succeed<S extends AnyServiceId>(service: S, implementation: ServiceType<S>): Layer<ServiceKey<S>, never> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`succeed:${formatServiceId(service)}`),
      token: service,
      build: () => implementation,
    });
  }

  /**
   * Provides the result of `factory`, called when the service is built.
   */
  static sync<S extends AnyServiceId>(service: S, factory: () => ServiceType<S>): Layer<ServiceKey<S>, never> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`sync:${formatServiceId(service)}`),
      token: service,
      build: () => factory(),
    });
  }

  /**
   * Provides a partial implementation for tests. Reading a member that `partial` doesn't have
   * throws `UnimplementedMockMethodError`.
   */
  static mock<S extends AnyServiceId>(service: S, partial: Partial<ServiceType<S>> = {}): Layer<ServiceKey<S>, never> {
    const serviceName = formatServiceId(service);
    return new Layer({
      _tag: 'Single',
      id: Symbol(`mock:${serviceName}`),
      token: service,
      build: () => {
        const target = partial as Record<PropertyKey, unknown>;
        return new Proxy(target, {
          get(obj, prop, receiver) {
            if (Reflect.has(obj, prop)) {
              return Reflect.get(obj, prop, receiver);
            }

            if (typeof prop === 'symbol' || SAFE_MOCK_PROPS.has(prop)) {
              return undefined;
            }

            throw new UnimplementedMockMethodError(serviceName, prop);
          },
        });
      },
    });
  }

  /**
   * Builds a service from a class, with its constructor arguments listed explicitly:
   * as a tuple (`[A, optional(B)]`) or an object (`{ a: A }`).
   * Pass a token first to bind an abstract class or a `ServiceTag` to the class.
   */
  static fromClass<Ctor extends Constructor<any, []>>(ctor: Ctor): Layer<ServiceKey<Ctor>, never>;
  static fromClass<Ctor extends Constructor<any, any>, const Deps extends DepSpecTuple<ConstructorParameters<Ctor>>>(
    ctor: Ctor,
    deps: Deps,
  ): Layer<ServiceKey<Ctor>, DepsKeys<Deps>>;
  static fromClass<Ctor extends Constructor<any, any>, const Deps extends DepSpecRecord>(
    ctor: Ctor,
    deps: RecordDepsForCtor<Ctor, Deps>,
  ): Layer<ServiceKey<Ctor>, DepsKeys<Deps>>;
  static fromClass<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, []>>(service: S, impl: Impl): Layer<ServiceKey<S>, never>;
  static fromClass<
    S extends AnyServiceId,
    Impl extends Constructor<ServiceType<S>, any>,
    const Deps extends DepSpecTuple<ConstructorParameters<Impl>>,
  >(service: S, impl: Impl, deps: Deps): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static fromClass<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>, const Deps extends DepSpecRecord>(
    service: S,
    impl: Impl,
    deps: RecordDepsForCtor<Impl, Deps>,
  ): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static fromClass(serviceOrCtor: AnyServiceId, implOrDeps?: Constructor<any, any> | DepsArg, maybeDeps?: DepsArg): Layer<any, any> {
    const [Ctor, deps] = typeof implOrDeps === 'function' ? [implOrDeps, maybeDeps] : [serviceOrCtor as Constructor<any, any>, implOrDeps];

    return new Layer(classNode('class', serviceOrCtor, Ctor, deps));
  }

  /**
   * Builds a service from a class that needs no constructor arguments (dependencies come from `inject()`),
   * or that declares them in `static deps` (an object) or `static inject` (a tuple).
   * The declaration is checked against the constructor at compile time.
   */
  static auto<Ctor extends Constructor<any, any>>(ctor: Ctor & NoInfer<AutoInjectable<Ctor>>): Layer<ServiceKey<Ctor>, DepsKeys<AutoDeps<Ctor>>>;
  static auto<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>>(
    service: S,
    impl: Impl & NoInfer<AutoInjectable<Impl>>,
  ): Layer<ServiceKey<S>, DepsKeys<AutoDeps<Impl>>>;
  static auto(serviceOrCtor: AnyServiceId, maybeImpl?: ClassWithDeps): Layer<any, any> {
    const Ctor = (maybeImpl ?? serviceOrCtor) as ClassWithDeps;

    return new Layer(classNode('auto', serviceOrCtor, Ctor, declaredDeps(Ctor)));
  }

  /**
   * Same as `Layer.wire(Layer.auto(A), Layer.auto(B), ...)`.
   */
  static classes<const Ctors extends readonly Constructor<any, any>[]>(
    ...ctors: Ctors & { readonly [K in keyof Ctors]: NoInfer<AutoInjectable<Ctors[K]>> }
  ): Layer<ServiceKey<Ctors[number]>, Exclude<DepsKeys<AutoDeps<Ctors[number]>>, ServiceKey<Ctors[number]>>> {
    if (ctors.length === 0) {
      return Layer.empty as unknown as Layer<ServiceKey<Ctors[number]>, Exclude<DepsKeys<AutoDeps<Ctors[number]>>, ServiceKey<Ctors[number]>>>;
    }

    return new Layer({
      _tag: 'Wire',
      layers: (ctors as readonly ClassWithDeps[]).map(Ctor => classNode('auto', Ctor, Ctor, declaredDeps(Ctor))),
    });
  }

  /**
   * `Layer.classes()` for a package's `module.ts`. Returns `AnyLayer`, so the package's
   * declaration files don't list every service type.
   */
  static module<const Ctors extends readonly Constructor<any, any>[]>(
    ...ctors: Ctors & { readonly [K in keyof Ctors]: NoInfer<AutoInjectable<Ctors[K]>> }
  ): AnyLayer {
    return Layer.classes(...ctors);
  }

  /**
   * A singleton built on first use instead of when the container is created.
   */
  static lazy<S extends AnyServiceId>(service: S, factory: (ctx: IBuildContext) => ServiceType<S>): Layer<ServiceKey<S>, never> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`lazy:${formatServiceId(service)}`),
      token: service,
      lifetime: 'singleton',
      lazy: true,
      build: factory,
    });
  }

  /**
   * Reads an externally owned value on each resolution, without caching or disposing it.
   */
  static external<S extends AnyServiceId>(service: S, read: () => ServiceType<S>): Layer<ServiceKey<S>, never> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`external:${formatServiceId(service)}`),
      token: service,
      lifetime: 'transient',
      build: read,
    });
  }

  /**
   * Like `Layer.auto()`, but every resolution creates a new instance.
   */
  static transient<Ctor extends Constructor<any, any>>(ctor: Ctor & NoInfer<AutoInjectable<Ctor>>): Layer<ServiceKey<Ctor>, DepsKeys<AutoDeps<Ctor>>>;
  static transient<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>>(
    service: S,
    impl: Impl & NoInfer<AutoInjectable<Impl>>,
  ): Layer<ServiceKey<S>, DepsKeys<AutoDeps<Impl>>>;
  static transient(serviceOrCtor: AnyServiceId, maybeImpl?: ClassWithDeps): Layer<any, any> {
    const Ctor = (maybeImpl ?? serviceOrCtor) as ClassWithDeps;

    return new Layer(classNode('transient', serviceOrCtor, Ctor, declaredDeps(Ctor), 'transient'));
  }

  /**
   * A class built once per container that resolves it, typically a child from `container.createChild()`.
   * Its dependencies come from that container, so it sees services the child replaced.
   */
  static scopedService<Ctor extends Constructor<any, any>>(ctor: Ctor & NoInfer<AutoInjectable<Ctor>>): Layer<ServiceKey<Ctor>, never>;
  static scopedService<Ctor extends Constructor<any, any>, const Deps extends DepSpecTuple<ConstructorParameters<Ctor>>>(
    ctor: Ctor,
    deps: Deps,
  ): Layer<ServiceKey<Ctor>, never>;
  static scopedService<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>>(
    service: S,
    impl: Impl & NoInfer<AutoInjectable<Impl>>,
  ): Layer<ServiceKey<S>, never>;
  static scopedService<
    S extends AnyServiceId,
    Impl extends Constructor<ServiceType<S>, any>,
    const Deps extends DepSpecTuple<ConstructorParameters<Impl>>,
  >(service: S, impl: Impl, deps: Deps): Layer<ServiceKey<S>, never>;
  static scopedService(serviceOrCtor: AnyServiceId, implOrDeps?: ClassWithDeps | DepsArg, maybeDeps?: DepsArg): Layer<any, never> {
    const [Ctor, deps] = typeof implOrDeps === 'function' ? [implOrDeps, maybeDeps] : [serviceOrCtor as ClassWithDeps, implOrDeps];

    return new Layer(classNode('scopedService', serviceOrCtor, Ctor, deps ?? declaredDeps(Ctor), 'scoped'));
  }

  /**
   * Like `Layer.scopedService()`, built by a factory.
   */
  static scopedFactory<S extends AnyServiceId>(service: S, factory: (ctx: IBuildContext) => ServiceType<S>): Layer<ServiceKey<S>, never> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`scopedFactory:${formatServiceId(service)}`),
      token: service,
      lifetime: 'scoped',
      build: factory,
    });
  }

  /**
   * Builds a service with a factory. A tuple of dependencies is passed as arguments, an object as one argument.
   */
  static make<S extends AnyServiceId, const Deps extends readonly AnyDepSpec[]>(
    service: S,
    deps: Deps,
    factory: (...args: ResolvedDeps<Deps>) => ServiceType<S>,
  ): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static make<S extends AnyServiceId, const Deps extends DepSpecRecord>(
    service: S,
    deps: Deps,
    factory: (deps: ResolvedDeps<Deps>) => ServiceType<S>,
  ): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static make(service: AnyServiceId, deps: DepsArg, factory: (...args: any[]) => unknown): Layer<any, any> {
    return new Layer({
      _tag: 'Single',
      id: Symbol(`make:${formatServiceId(service)}`),
      token: service,
      build: ({ resolve }) => {
        if (Array.isArray(deps)) {
          return factory(...deps.map(dep => resolve(dep)));
        }

        return factory(resolveRecord(deps as DepSpecRecord, resolve));
      },
    });
  }

  /**
   * Builds a service with a factory that gets the container's `Scope`, to register cleanup with `scope.onDispose()`.
   */
  static scoped<S extends AnyServiceId>(service: S, factory: (scope: Scope) => ServiceType<S>): Layer<ServiceKey<S>, never>;
  static scoped<S extends AnyServiceId, const Deps extends readonly AnyDepSpec[]>(
    service: S,
    deps: Deps,
    factory: (deps: ResolvedDeps<Deps>, scope: Scope) => ServiceType<S>,
  ): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static scoped<S extends AnyServiceId, const Deps extends DepSpecRecord>(
    service: S,
    deps: Deps,
    factory: (deps: ResolvedDeps<Deps>, scope: Scope) => ServiceType<S>,
  ): Layer<ServiceKey<S>, DepsKeys<Deps>>;
  static scoped(
    service: AnyServiceId,
    depsOrFactory: DepsArg | ((scope: Scope) => unknown),
    maybeFactory?: (deps: any, scope: Scope) => unknown,
  ): Layer<any, any> {
    if (typeof depsOrFactory === 'function') {
      return new Layer({
        _tag: 'Single',
        id: Symbol(`scoped:${formatServiceId(service)}`),
        token: service,
        build: ({ scope }) => depsOrFactory(scope),
      });
    }

    const deps = depsOrFactory;
    const factory = maybeFactory!;

    return new Layer({
      _tag: 'Single',
      id: Symbol(`scoped:${formatServiceId(service)}`),
      token: service,
      build: ({ resolve, scope }) => {
        if (Array.isArray(deps)) {
          return factory(
            deps.map(dep => resolve(dep)),
            scope,
          );
        }

        return factory(resolveRecord(deps as DepSpecRecord, resolve), scope);
      },
    });
  }

  /**
   * Runs code in the container lifecycle without a `Bootstrap` class.
   *
   * - A function runs in `register()`. If it returns a function, that function runs on dispose.
   * - `{ stage?, register?, load?, start? }` sets each hook separately.
   */
  static effect(effectFnOrHooks: ((scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<void>): Layer<never, never>;
  static effect<const Deps extends DepSpecRecord>(
    deps: Deps,
    effectFnOrHooks: ((deps: ResolvedDeps<Deps>, scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<ResolvedDeps<Deps>>,
  ): Layer<never, DepsKeys<Deps>>;
  static effect(
    depsOrEffect: DepSpecRecord | ((scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<void>,
    maybeEffect?: ((deps: any, scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<any>,
  ): Layer<never, any> {
    const hasDeps = maybeEffect !== undefined;
    const deps = hasDeps ? (depsOrEffect as DepSpecRecord) : undefined;
    const raw = hasDeps ? maybeEffect : (depsOrEffect as ((scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<void>);

    const hooks: EffectLifecycleHooks<any> =
      typeof raw === 'function'
        ? {
            name: raw.name || 'Effect',
            stage: 'main',
            register: hasDeps
              ? (resolvedDeps, scope) => raw(resolvedDeps, scope)
              : (_deps, scope) => (raw as (scope: Scope) => void | Disposer | Promise<void>)(scope),
          }
        : raw;

    const name = hooks.name ?? 'Effect';
    const stage: LifecycleStage = hooks.stage ?? 'main';

    return new Layer({
      _tag: 'Effect',
      id: Symbol(`effect:${name}`),
      name,
      stage,
      build: ({ resolve }) => {
        const resolvedDeps = deps !== undefined ? resolveRecord(deps, resolve) : undefined;
        const wrapHook = (fn?: (d: any, scope: Scope) => void | Disposer | Promise<void>) => {
          if (!fn) {
            return undefined;
          }

          return (scope: Scope): void | Promise<void> => {
            const result = fn(resolvedDeps, scope);

            if (typeof result === 'function') {
              scope.onDispose(result);
              return undefined;
            }

            return result;
          };
        };

        return {
          lifecycleStage: stage,
          register: wrapHook(hooks.register),
          load: wrapHook(hooks.load),
          start: wrapHook(hooks.start),
        };
      },
    });
  }

  /**
   * Adds an item to a `MultiServiceTag`. Items from all layers are kept.
   */
  static contribute<M extends AnyMultiServiceTag>(multiService: M, value: MultiServiceItem<M>): Layer<never, never>;
  static contribute<M extends AnyMultiServiceTag, const Deps extends readonly AnyDepSpec[]>(
    multiService: M,
    deps: Deps,
    factory: (...args: ResolvedDeps<Deps>) => MultiServiceItem<M>,
  ): Layer<never, DepsKeys<Deps>>;
  static contribute<M extends AnyMultiServiceTag, const Deps extends DepSpecRecord>(
    multiService: M,
    deps: Deps,
    factory: (deps: ResolvedDeps<Deps>, scope: Scope) => MultiServiceItem<M>,
  ): Layer<never, DepsKeys<Deps>>;
  static contribute(multiService: AnyMultiServiceTag, valueOrDeps: unknown, maybeFactory?: (...args: any[]) => unknown): Layer<never, any> {
    if (maybeFactory === undefined) {
      return new Layer({
        _tag: 'Contribute',
        id: Symbol(`contribute:${multiService.id}`),
        token: multiService,
        build: () => valueOrDeps,
      });
    }

    const deps = valueOrDeps as DepsArg;

    return new Layer({
      _tag: 'Contribute',
      id: Symbol(`contribute:${multiService.id}`),
      token: multiService,
      build: ({ resolve, scope }) => {
        if (Array.isArray(deps)) {
          return maybeFactory(...deps.map(dep => resolve(dep)));
        }

        return maybeFactory(resolveRecord(deps as DepSpecRecord, resolve), scope);
      },
    });
  }

  /**
   * Adds an instance of `impl` to a `MultiServiceTag`.
   */
  static contributeClass<M extends AnyMultiServiceTag, Impl extends Constructor<MultiServiceItem<M>, []>>(
    multiService: M,
    impl: Impl,
  ): Layer<never, never>;
  static contributeClass<
    M extends AnyMultiServiceTag,
    Impl extends Constructor<MultiServiceItem<M>, any>,
    const Deps extends DepSpecTuple<ConstructorParameters<Impl>>,
  >(multiService: M, impl: Impl, deps: Deps): Layer<never, DepsKeys<Deps>>;
  static contributeClass<M extends AnyMultiServiceTag, Impl extends Constructor<MultiServiceItem<M>, any>, const Deps extends DepSpecRecord>(
    multiService: M,
    impl: Impl,
    deps: RecordDepsForCtor<Impl, Deps>,
  ): Layer<never, DepsKeys<Deps>>;
  static contributeClass(multiService: AnyMultiServiceTag, impl: Constructor<any, any>, deps?: DepsArg): Layer<never, any> {
    return new Layer({
      _tag: 'Contribute',
      id: Symbol(`contributeClass:${multiService.id}:${impl.name || 'Class'}`),
      token: multiService,
      build: ({ resolve }) => instantiateClass(impl, deps, resolve),
    });
  }

  /**
   * Merges two layers in parallel (same as `left.merge(right)`).
   */
  static merge<ROut1, RIn1, ROut2, RIn2>(left: Layer<ROut1, RIn1>, right: Layer<ROut2, RIn2>): Layer<ROut1 | ROut2, RIn1 | RIn2> {
    return left.merge(right);
  }

  /**
   * Combines layers without letting them use each other's services.
   * For the same token, the later layer wins; `MultiServiceTag` items from all layers are kept.
   */
  static mergeAll<const Layers extends readonly AnyLayer[]>(...layers: Layers): Layer<LayerOut<Layers[number]>, LayerIn<Layers[number]>> {
    if (layers.length === 0) {
      return Layer.empty as unknown as Layer<LayerOut<Layers[number]>, LayerIn<Layers[number]>>;
    }

    let acc: AnyLayer = layers[0]!;

    for (let i = 1; i < layers.length; i++) {
      acc = acc.merge(layers[i]!);
    }

    return acc as unknown as Layer<LayerOut<Layers[number]>, LayerIn<Layers[number]>>;
  }

  /**
   * Combines layers that can use each other's services, in any order.
   * The result requires only what none of them provides.
   * For the same token, the later layer wins; `MultiServiceTag` items from all layers are kept.
   */
  static wire<const Layers extends readonly AnyLayer[]>(
    ...layers: Layers
  ): Layer<LayerOut<Layers[number]>, Exclude<LayerIn<Layers[number]>, LayerOut<Layers[number]>>> {
    if (layers.length === 0) {
      return Layer.empty as unknown as Layer<LayerOut<Layers[number]>, Exclude<LayerIn<Layers[number]>, LayerOut<Layers[number]>>>;
    }

    return new Layer({
      _tag: 'Wire',
      layers: layers.map(l => l[LayerNodeSymbol]),
    });
  }

  /**
   * `Layer.wire()` for an array built at runtime. Missing dependencies are not checked at compile time.
   */
  static wireAll(layers: readonly AnyLayer[]): Layer<any, never> {
    if (layers.length === 0) {
      return Layer.empty as Layer<any, never>;
    }

    return new Layer({
      _tag: 'Wire',
      layers: layers.map(l => l[LayerNodeSymbol]),
    });
  }

  /**
   * `target.provide(provider)`. With only `provider`, returns a function for `pipe()`.
   */
  static provide<ROutP, RInP>(provider: Layer<ROutP, RInP>): <ROutT, RInT>(target: Layer<ROutT, RInT>) => Layer<ROutT, RInP | Exclude<RInT, ROutP>>;
  static provide<ROutT, RInT, ROutP, RInP>(target: Layer<ROutT, RInT>, provider: Layer<ROutP, RInP>): Layer<ROutT, RInP | Exclude<RInT, ROutP>>;
  static provide(first: AnyLayer, second?: AnyLayer): AnyLayer | ((target: AnyLayer) => AnyLayer) {
    if (second !== undefined) {
      return first.provide(second);
    }

    return (target: AnyLayer) => target.provide(first);
  }

  /**
   * `target.provideMerge(provider)`. With only `provider`, returns a function for `pipe()`.
   */
  static provideMerge<ROutP, RInP>(
    provider: Layer<ROutP, RInP>,
  ): <ROutT, RInT>(target: Layer<ROutT, RInT>) => Layer<ROutT | ROutP, RInP | Exclude<RInT, ROutP>>;
  static provideMerge<ROutT, RInT, ROutP, RInP>(
    target: Layer<ROutT, RInT>,
    provider: Layer<ROutP, RInP>,
  ): Layer<ROutT | ROutP, RInP | Exclude<RInT, ROutP>>;
  static provideMerge(first: AnyLayer, second?: AnyLayer): AnyLayer | ((target: AnyLayer) => AnyLayer) {
    if (second !== undefined) {
      return first.provideMerge(second);
    }

    return (target: AnyLayer) => target.provideMerge(first);
  }

  /**
   * `base.override(...overrides)` as a function for `pipe()`.
   */
  static override<const Overrides extends readonly AnyLayer[]>(
    ...overrides: Overrides
  ): <ROut, RIn>(
    base: Layer<ROut, RIn>,
  ) => Layer<
    ROut | LayerOut<Overrides[number]>,
    Exclude<RIn, LayerOut<Overrides[number]>> | Exclude<LayerIn<Overrides[number]>, ROut | LayerOut<Overrides[number]>>
  > {
    return base => base.override(...overrides);
  }

  /**
   * Same as `layer.fresh()`.
   */
  static fresh<ROut, RIn>(layer: Layer<ROut, RIn>): Layer<ROut, RIn> {
    return layer.fresh();
  }
}

function declaredDeps(Ctor: ClassWithDeps): DepsArg | undefined {
  return Ctor.deps ?? Ctor.inject;
}

function classNode(kind: string, token: AnyServiceId, Ctor: Constructor<any, any>, deps: DepsArg | undefined, lifetime?: ServiceLifetime): LayerNode {
  return {
    _tag: 'Single',
    id: Symbol(`${kind}:${formatServiceId(token)}`),
    token,
    ...(lifetime && { lifetime }),
    build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
  };
}

function resolveRecord(deps: DepSpecRecord, resolve: BuildContext['resolve']): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};

  for (const [key, dep] of Object.entries(deps)) {
    resolved[key] = resolve(dep);
  }

  return resolved;
}

function instantiateClass(Ctor: Constructor<any, any>, deps: DepsArg | undefined, resolve: BuildContext['resolve']): unknown {
  if (deps === undefined) {
    return new Ctor();
  }

  if (Array.isArray(deps)) {
    const args = deps.map(dep => resolve(dep));
    return new Ctor(...args);
  }

  return new Ctor(resolveRecord(deps as DepSpecRecord, resolve));
}
