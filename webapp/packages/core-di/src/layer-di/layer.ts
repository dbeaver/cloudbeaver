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

interface IInvalidDepsError {
  readonly __invalidDeps__: 'static deps or static inject does not match constructor parameters';
}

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
 * A composable, immutable recipe describing how to construct services `ROut`
 * given required dependencies `RIn`, inspired by Effect's `Layer`.
 *
 * - `ROut` (contravariant): services provided by this layer.
 * - `RIn` (covariant): services required by this layer (`never` means self-contained).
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
   * Deeply replaces one or more services anywhere inside this layer's dependency graph.
   * Ideal for tests, mocks, Storybook, and environment-specific swaps.
   *
   * Overriding layers may themselves depend on other services from this layer.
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
   * Disables memoization sharing for this layer so every consumer gets a fresh instance.
   */
  fresh(): Layer<ROut, RIn> {
    return new Layer({
      _tag: 'Fresh',
      inner: this[LayerNodeSymbol],
    });
  }

  /**
   * Pipe helper for functional composition.
   */
  pipe<B>(ab: (a: this) => B): B;
  pipe<B, C>(ab: (a: this) => B, bc: (b: B) => C): C;
  pipe<B, C, D>(ab: (a: this) => B, bc: (b: B) => C, cd: (c: C) => D): D;
  pipe<B, C, D, E>(ab: (a: this) => B, bc: (b: B) => C, cd: (c: C) => D, de: (d: D) => E): E;
  pipe(...fns: Array<(arg: any) => any>): unknown {
    return fns.reduce<unknown>((acc, fn) => fn(acc), this);
  }

  // ---------------------------------------------------------------------------
  // Static Constructors & Combinators
  // ---------------------------------------------------------------------------

  /**
   * Empty layer providing and requiring nothing.
   */
  static readonly empty: Layer<never, never> = new Layer({ _tag: 'Empty' });

  /**
   * Provides a constant instance or implementation for a service.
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
   * Lazily computes a service instance with no dependencies.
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
   * Creates a Proxy-backed partial mock layer for tests.
   * Implemented properties/methods work normally; accessing any unimplemented property
   * throws `UnimplementedMockMethodError` with the exact service and property name.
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
   * Builds a service from a TypeScript class with compile-time checked constructor dependencies.
   * Supports zero-arg classes, positional tuples (`[A, optional(B)]`), named object deps (`{ a: A }`),
   * and binding an abstract class / `ServiceTag` to a concrete implementation class.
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
  static fromClass<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, []>>(
    service: S,
    impl: Impl,
  ): Layer<ServiceKey<S>, never>;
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
  static fromClass(
    serviceOrCtor: AnyServiceId,
    implOrDeps?: Constructor<any, any> | DepsArg,
    maybeDeps?: DepsArg,
  ): Layer<any, any> {
    let token: AnyServiceId;
    let Ctor: Constructor<any, any>;
    let deps: DepsArg | undefined;

    if (typeof implOrDeps === 'function') {
      token = serviceOrCtor;
      Ctor = implOrDeps;
      deps = maybeDeps;
    } else {
      token = serviceOrCtor;
      Ctor = serviceOrCtor as Constructor<any, any>;
      deps = implOrDeps;
    }

    return new Layer({
      _tag: 'Single',
      id: Symbol(`class:${formatServiceId(token)}`),
      token,
      build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
    });
  }

  /**
   * Builds a service from a class using its self-declared dependency metadata:
   * - `static readonly deps = { a: ServiceA, b: optional(ServiceB) } as const` (single source of truth!)
   * - `static readonly inject = [ServiceA, optional(ServiceB)] as const` (positional)
   * - or a zero-argument constructor.
   *
   * Compile-time verifies that `deps` / `inject` matches the constructor signature!
   */
  static auto<Ctor extends Constructor<any, any>>(
    ctor: Ctor & NoInfer<AutoInjectable<Ctor>>,
  ): Layer<ServiceKey<Ctor>, DepsKeys<AutoDeps<Ctor>>>;
  static auto<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>>(
    service: S,
    impl: Impl & NoInfer<AutoInjectable<Impl>>,
  ): Layer<ServiceKey<S>, DepsKeys<AutoDeps<Impl>>>;
  static auto(
    serviceOrCtor: AnyServiceId,
    maybeImpl?: Constructor<any, any> & {
      readonly deps?: DepSpecRecord;
      readonly inject?: readonly AnyDepSpec[];
    },
  ): Layer<any, any> {
    const token = serviceOrCtor;
    const Ctor = (maybeImpl ?? serviceOrCtor) as Constructor<any, any> & {
      readonly deps?: DepSpecRecord;
      readonly inject?: readonly AnyDepSpec[];
    };

    const deps: DepsArg | undefined = Ctor.deps ?? Ctor.inject;

    return new Layer({
      _tag: 'Single',
      id: Symbol(`auto:${formatServiceId(token)}`),
      token,
      build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
    });
  }

  /**
   * Shorthand that registers and wires multiple auto-injectable classes in a single call.
   * Equivalent to `Layer.wire(...ctors.map(c => Layer.auto(c)))` with full compile-time checks.
   */
  static classes<const Ctors extends readonly Constructor<any, any>[]>(
    ...ctors: Ctors & { readonly [K in keyof Ctors]: NoInfer<AutoInjectable<Ctors[K]>> }
  ): Layer<ServiceKey<Ctors[number]>, Exclude<DepsKeys<AutoDeps<Ctors[number]>>, ServiceKey<Ctors[number]>>> {
    if (ctors.length === 0) {
      return Layer.empty as unknown as Layer<
        ServiceKey<Ctors[number]>,
        Exclude<DepsKeys<AutoDeps<Ctors[number]>>, ServiceKey<Ctors[number]>>
      >;
    }

    const nodes: LayerNode[] = (ctors as readonly Constructor<any, any>[]).map(ctor => {
      const Ctor = ctor as Constructor<any, any> & {
        readonly deps?: DepSpecRecord;
        readonly inject?: readonly AnyDepSpec[];
      };

      const deps: DepsArg | undefined = Ctor.deps ?? Ctor.inject;

      return {
        _tag: 'Single',
        id: Symbol(`auto:${formatServiceId(Ctor)}`),
        token: Ctor,
        build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
      };
    });

    return new Layer({
      _tag: 'Wire',
      layers: nodes,
    });
  }

  /**
   * Declares a package module layer from auto-injectable classes (and/or nested layers).
   * Compile-time checks every class's `static readonly deps` / `static readonly inject`
   * against its constructor while returning portable `AnyLayer` for fast, clean `.d.ts` emit.
   */
  static module<const Ctors extends readonly Constructor<any, any>[]>(
    ...ctors: Ctors & { readonly [K in keyof Ctors]: NoInfer<AutoInjectable<Ctors[K]>> }
  ): AnyLayer {
    return Layer.classes(...ctors);
  }

  /**
   * Registers a lazy singleton service that is NOT constructed eagerly during container startup,
   * and is instantiated once on first `get()` call.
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
   * Registers a transient auto-injectable class: never eagerly constructed;
   * every `container.get()` / `container.getUnsafe()` creates a fresh instance.
   */
  static transient<Ctor extends Constructor<any, any>>(
    ctor: Ctor & NoInfer<AutoInjectable<Ctor>>,
  ): Layer<ServiceKey<Ctor>, DepsKeys<AutoDeps<Ctor>>>;
  static transient<S extends AnyServiceId, Impl extends Constructor<ServiceType<S>, any>>(
    service: S,
    impl: Impl & NoInfer<AutoInjectable<Impl>>,
  ): Layer<ServiceKey<S>, DepsKeys<AutoDeps<Impl>>>;
  static transient(
    serviceOrCtor: AnyServiceId,
    maybeImpl?: Constructor<any, any> & {
      readonly deps?: DepSpecRecord;
      readonly inject?: readonly AnyDepSpec[];
    },
  ): Layer<any, any> {
    const token = serviceOrCtor;
    const Ctor = (maybeImpl ?? serviceOrCtor) as Constructor<any, any> & {
      readonly deps?: DepSpecRecord;
      readonly inject?: readonly AnyDepSpec[];
    };

    const deps: DepsArg | undefined = Ctor.deps ?? Ctor.inject;

    return new Layer({
      _tag: 'Single',
      id: Symbol(`transient:${formatServiceId(token)}`),
      token,
      lifetime: 'transient',
      build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
    });
  }

  /**
   * Registers a per-container-scope service class template:
   * NOT eagerly constructed in the root container; instantiated, cached, and disposed
   * within each child container (created via `container.createChild(...)`) that resolves it.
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
  static scopedService(
    serviceOrCtor: AnyServiceId,
    implOrDeps?:
      | (Constructor<any, any> & {
          readonly deps?: DepSpecRecord;
          readonly inject?: readonly AnyDepSpec[];
        })
      | DepsArg,
    maybeDeps?: DepsArg,
  ): Layer<any, never> {
    let token: AnyServiceId;
    let Ctor: Constructor<any, any> & {
      readonly deps?: DepSpecRecord;
      readonly inject?: readonly AnyDepSpec[];
    };
    let deps: DepsArg | undefined;

    if (typeof implOrDeps === 'function') {
      token = serviceOrCtor;
      Ctor = implOrDeps;
      deps = maybeDeps ?? Ctor.deps ?? Ctor.inject;
    } else {
      token = serviceOrCtor;
      Ctor = serviceOrCtor as Constructor<any, any> & {
        readonly deps?: DepSpecRecord;
        readonly inject?: readonly AnyDepSpec[];
      };
      deps = implOrDeps ?? Ctor.deps ?? Ctor.inject;
    }

    return new Layer({
      _tag: 'Single',
      id: Symbol(`scopedService:${formatServiceId(token)}`),
      token,
      lifetime: 'scoped',
      build: ({ resolve }) => instantiateClass(Ctor, deps, resolve),
    });
  }

  /**
   * Registers a per-container-scope factory template:
   * NOT eagerly constructed in the root container; evaluated inside each child container
   * that resolves it (with access to child-container-provided services and scope).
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
   * Builds a service from a factory function with declared dependencies (tuple or named object).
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
   * Builds a resource-managed service with access to a `Scope` for LIFO cleanup (`scope.onDispose`).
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
   * Declares a lightweight lifecycle / registration side effect without needing a boilerplate `Bootstrap` class
   * (inspired by Effect's `Layer.scopedDiscard`).
   *
   * - Passing a function runs it in `register(scope)` (if it returns a disposer function, it is auto-registered in `scope`).
   * - Passing `{ stage?, register?, load?, start? }` participates in the full container lifecycle.
   */
  static effect(
    effectFnOrHooks: ((scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<void>,
  ): Layer<never, never>;
  static effect<const Deps extends DepSpecRecord>(
    deps: Deps,
    effectFnOrHooks: ((deps: ResolvedDeps<Deps>, scope: Scope) => void | Disposer | Promise<void>) | EffectLifecycleHooks<ResolvedDeps<Deps>>,
  ): Layer<never, DepsKeys<Deps>>;
  static effect(
    depsOrEffect:
      | DepSpecRecord
      | ((scope: Scope) => void | Disposer | Promise<void>)
      | EffectLifecycleHooks<void>,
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
   * Contributes an item to a `MultiServiceTag` extension point without overwriting other contributions.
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
  static contribute(
    multiService: AnyMultiServiceTag,
    valueOrDeps: unknown,
    maybeFactory?: (...args: any[]) => unknown,
  ): Layer<never, any> {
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
   * Contributes a class instance to a `MultiServiceTag` extension point.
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
  static contributeClass<
    M extends AnyMultiServiceTag,
    Impl extends Constructor<MultiServiceItem<M>, any>,
    const Deps extends DepSpecRecord,
  >(multiService: M, impl: Impl, deps: RecordDepsForCtor<Impl, Deps>): Layer<never, DepsKeys<Deps>>;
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
   * Merges any number of layers in parallel without cross-wiring their inputs/outputs.
   * Later layers win on single-service token conflicts; multi-service contributions are preserved from all layers.
   */
  static mergeAll<const Layers extends readonly AnyLayer[]>(
    ...layers: Layers
  ): Layer<LayerOut<Layers[number]>, LayerIn<Layers[number]>> {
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
   * Wires a collection of layers together in any order, automatically satisfying
   * internal dependencies between them while checking all remaining external requirements at compile time.
   * Later layers win on single-service token conflicts; multi-service contributions accumulate.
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
   * Wires a dynamic array of layers together (ideal for plugin sets and app composition).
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
   * Effect-style pipeable or direct `provide`.
   */
  static provide<ROutP, RInP>(
    provider: Layer<ROutP, RInP>,
  ): <ROutT, RInT>(target: Layer<ROutT, RInT>) => Layer<ROutT, RInP | Exclude<RInT, ROutP>>;
  static provide<ROutT, RInT, ROutP, RInP>(
    target: Layer<ROutT, RInT>,
    provider: Layer<ROutP, RInP>,
  ): Layer<ROutT, RInP | Exclude<RInT, ROutP>>;
  static provide(first: AnyLayer, second?: AnyLayer): AnyLayer | ((target: AnyLayer) => AnyLayer) {
    if (second !== undefined) {
      return first.provide(second);
    }

    return (target: AnyLayer) => target.provide(first);
  }

  /**
   * Effect-style pipeable or direct `provideMerge`.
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
   * Effect-style pipeable `override`.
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
   * Marks a layer as non-memoized so each resolution creates a fresh instance.
   */
  static fresh<ROut, RIn>(layer: Layer<ROut, RIn>): Layer<ROut, RIn> {
    return layer.fresh();
  }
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
