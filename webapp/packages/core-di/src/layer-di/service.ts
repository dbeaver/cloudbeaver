/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export const ServiceTagBrand: unique symbol = Symbol('ServiceTag');
export const MultiServiceTagBrand: unique symbol = Symbol('MultiServiceTag');
export const OptionalDepBrand: unique symbol = Symbol('OptionalDep');

declare const ServiceSlotTypeBrand: unique symbol;
declare const ServiceSlotIdBrand: unique symbol;

/**
 * Any concrete class constructor.
 */
export type Constructor<T = any, Args extends readonly any[] = any[]> = new (...args: Args) => T;

/**
 * Any concrete or abstract class constructor.
 * Allows using abstract classes as DI tokens without extra boilerplate.
 */
export type AbstractConstructor<T = any> = abstract new (...args: any[]) => T;

/**
 * Nominal tag token representing a single service contract (interface, function, or config value).
 */
export interface IServiceTag<out T, Id = T> {
  readonly [ServiceTagBrand]: true;
  readonly id: string;
  /** Phantom type carriers — never exist at runtime. */
  readonly _type?: () => T;
  readonly _id?: Id;
}

export type ServiceTag<T, Id = T> = IServiceTag<T, Id>;

/**
 * Nominal tag token representing an extensible multi-binding collection (`readonly T[]`).
 * Replaces untyped `getServices(Token)` with compile-time type safety.
 */
export interface IMultiServiceTag<out T, Id = T> {
  readonly [MultiServiceTagBrand]: true;
  readonly id: string;
  /** Phantom type carriers — never exist at runtime. */
  readonly _item?: () => T;
  readonly _id?: Id;
}

export type MultiServiceTag<T, Id = T> = IMultiServiceTag<T, Id>;

export type AnyMultiServiceTag = IMultiServiceTag<any, any>;

/**
 * Any valid single-service identifier: a `ServiceTag` or a TypeScript class (concrete or abstract).
 */
export type ServiceId<T = any> = IServiceTag<T, any> | AbstractConstructor<T>;

export type AnyServiceId = ServiceId<any>;

/**
 * Marks a dependency as optional: resolves to `ServiceType<S> | undefined`
 * and does NOT add `S` to a layer's required dependencies (`RIn`).
 */
export interface IOptionalDep<S extends AnyServiceId = AnyServiceId> {
  readonly [OptionalDepBrand]: true;
  readonly service: S;
}

export type OptionalDep<S extends AnyServiceId = AnyServiceId> = IOptionalDep<S>;

/**
 * Any dependency specifier usable in `Layer.fromClass`, `Layer.auto`, `Layer.make`,
 * `Layer.scoped`, `Layer.effect`, or `Layer.contribute`.
 */
export type DepSpec<T = any> =
  | ServiceId<T>
  | (T extends readonly (infer Item)[] ? IMultiServiceTag<Item, any> : never)
  | (undefined extends T ? ServiceId<Exclude<T, undefined>> | IOptionalDep<ServiceId<Exclude<T, undefined>>> : never);

export type AnyDepSpec = AnyServiceId | AnyMultiServiceTag | IOptionalDep<AnyServiceId>;

/**
 * Type-level slot stored in `Layer<ROut, RIn>` and `Container<RProvided>`.
 * Invariant in `T` so subtypes cannot silently satisfy unrelated service slots.
 */
export interface IService<T, Id = T> {
  readonly [ServiceSlotTypeBrand]: (value: T) => T;
  readonly [ServiceSlotIdBrand]: Id;
}

export type Service<T, Id = T> = IService<T, Id>;

/**
 * Extracts the runtime value type `T` from a `ServiceId`, `MultiServiceTag`, or `OptionalDep`.
 */
export type ServiceType<S> =
  S extends OptionalDep<infer Inner>
    ? ServiceType<Inner> | undefined
    : S extends MultiServiceTag<infer Item, any>
      ? readonly Item[]
      : S extends ServiceTag<infer T, any>
        ? T
        : S extends AbstractConstructor<infer T>
          ? T
          : never;

/**
 * Extracts the element type `T` from a `MultiServiceTag<T>`.
 */
export type MultiServiceItem<M> = M extends MultiServiceTag<infer Item, any> ? Item : never;

/**
 * Converts a `ServiceId` (class or tag) into its canonical type-level `Service` slot.
 */
export type ServiceKey<S> =
  S extends ServiceTag<infer T, infer Id>
    ? Service<T, Id>
    : S extends AbstractConstructor<infer T>
      ? Service<T, T>
      : never;

/**
 * Tuple of `DepSpec`s corresponding element-by-element to `Args`.
 */
export type DepSpecTuple<Args extends readonly any[]> = {
  readonly [K in keyof Args]: DepSpec<Args[K]>;
};

/**
 * Record mapping arbitrary property names to `DepSpec`s (used by `static readonly deps` and `Layer.make`).
 */
export type DepSpecRecord = Readonly<Record<string, AnyDepSpec>>;

/**
 * Resolves a tuple or record of `DepSpec`s to their runtime instance types.
 */
export type ResolvedDeps<Deps> =
  Deps extends readonly AnyDepSpec[]
    ? { [K in keyof Deps]: ServiceType<Deps[K]> }
    : Deps extends DepSpecRecord
      ? { readonly [K in keyof Deps]: ServiceType<Deps[K]> }
      : never;

/**
 * Ergonomic alias for typing a class constructor from its `static readonly deps` object
 * (single source of truth for dependencies!).
 *
 * @example
 * ```ts
 * export class RootBootstrap extends Bootstrap {
 *   static readonly deps = {
 *     settings: SettingsService,
 *     analytics: optional(AnalyticsService),
 *   } as const;
 *
 *   constructor(private readonly deps: Inject<typeof RootBootstrap.deps>) {
 *     super();
 *   }
 * }
 * ```
 */
export type Inject<Deps extends DepSpecRecord> = ResolvedDeps<Deps>;
export type DepsOf<Deps extends DepSpecRecord> = ResolvedDeps<Deps>;

type SingleDepKey<D> = D extends OptionalDep<any> ? never : D extends AnyMultiServiceTag ? never : ServiceKey<D>;

/**
 * Extracts the union of required `ServiceKey`s from a tuple or record of `DepSpec`s.
 * `optional(...)` and `MultiServiceTag` dependencies do not add required entries to `RIn`.
 */
export type DepsKeys<Deps> =
  Deps extends readonly AnyDepSpec[]
    ? SingleDepKey<Deps[number]>
    : Deps extends DepSpecRecord
      ? SingleDepKey<Deps[keyof Deps]>
      : never;

/**
 * Creates a `ServiceTag` for an interface or service contract.
 */
export function createService<T>(id: string): ServiceTag<T, T> {
  return Object.freeze({
    [ServiceTagBrand]: true as const,
    id,
  });
}

/**
 * Creates a `ServiceTag` with a literal ID type (ideal for primitives like `string`/`number`
 * or multiple tokens sharing the same structural type).
 */
export function defineService<const Id extends string>(id: Id): <T>() => ServiceTag<T, Id> {
  return <T>(): ServiceTag<T, Id> =>
    Object.freeze({
      [ServiceTagBrand]: true as const,
      id,
    });
}

/**
 * Creates a `MultiServiceTag` representing a typed extension point (`readonly T[]`).
 */
export function createMultiService<T>(id: string): MultiServiceTag<T, T> {
  return Object.freeze({
    [MultiServiceTagBrand]: true as const,
    id,
  });
}

/**
 * Creates a `MultiServiceTag` with a literal ID type.
 */
export function defineMultiService<const Id extends string>(id: Id): <T>() => MultiServiceTag<T, Id> {
  return <T>(): MultiServiceTag<T, Id> =>
    Object.freeze({
      [MultiServiceTagBrand]: true as const,
      id,
    });
}

/**
 * Marks a service dependency as optional (`T | undefined`).
 */
export function optional<S extends AnyServiceId>(service: S): OptionalDep<S> {
  return Object.freeze({
    [OptionalDepBrand]: true as const,
    service,
  });
}

export function isServiceTag(value: unknown): value is ServiceTag<any, any> {
  return typeof value === 'object' && value !== null && (value as Record<PropertyKey, unknown>)[ServiceTagBrand] === true;
}

export function isMultiServiceTag(value: unknown): value is AnyMultiServiceTag {
  return typeof value === 'object' && value !== null && (value as Record<PropertyKey, unknown>)[MultiServiceTagBrand] === true;
}

export function isOptionalDep(value: unknown): value is OptionalDep<AnyServiceId> {
  return typeof value === 'object' && value !== null && (value as Record<PropertyKey, unknown>)[OptionalDepBrand] === true;
}

export function formatServiceId(serviceId: AnyServiceId | AnyMultiServiceTag): string {
  if (isServiceTag(serviceId) || isMultiServiceTag(serviceId)) {
    return serviceId.id;
  }

  if (typeof serviceId === 'function') {
    return serviceId.name || '<AnonymousClass>';
  }

  return String(serviceId);
}
