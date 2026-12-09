/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Exit, Layer, Scope } from 'effect';

import { IServiceProvider } from './IServiceProvider.js';
import { BindingKind, getServiceDependencies, type IServiceAlias, type IServiceFactory, type ServiceType } from './injectable.js';

type ServiceKey = ServiceType<unknown>;

interface IBinding {
  readonly dependencies: () => readonly ServiceKey[];
  readonly create: (...args: unknown[]) => unknown;
  readonly owned: boolean;
}

/** Compatibility registration surface for the existing plugin modules. */
export class ServiceBindings {
  private readonly bindings = new Map<ServiceKey, IBinding[]>();

  addSingleton<T>(key: ServiceType<T>, implementation: T | ServiceType<T> | IServiceFactory<T> | IServiceAlias<T> = key): this {
    let binding: IBinding;

    if (typeof implementation === 'function') {
      const Constructor = implementation as new (...args: unknown[]) => T;
      binding = { dependencies: () => getServiceDependencies(Constructor), create: (...args) => new Constructor(...args), owned: true };
    } else if (hasBindingKind(implementation)) {
      binding =
        implementation[BindingKind] === 'alias'
          ? { dependencies: () => [implementation.target], create: value => value, owned: false }
          : { dependencies: () => implementation.dependencies, create: implementation.create, owned: false };
    } else {
      binding = { dependencies: () => [], create: () => implementation, owned: false };
    }

    const existing = this.bindings.get(key);

    if (existing) {
      existing.push(binding);
    } else {
      this.bindings.set(key, [binding]);
    }

    return this;
  }

  build(): EffectServiceProvider {
    this.validate();
    return new EffectServiceProvider(this.bindings);
  }

  private validate(): void {
    const active = new Set<IBinding>();
    const complete = new Set<IBinding>();

    const visit = (key: ServiceKey, binding: IBinding): void => {
      if (complete.has(binding)) {
        return;
      }

      if (active.has(binding)) {
        throw new Error(`Circular service dependency: ${key.name}`);
      }

      active.add(binding);

      for (const dependency of binding.dependencies()) {
        if (dependency === IServiceProvider) {
          continue;
        }

        const target = this.bindings.get(dependency)?.at(-1);

        if (!target) {
          throw new Error(`No service of type "${dependency.name}" is registered (required by ${key.name})`);
        }

        visit(dependency, target);
      }

      active.delete(binding);
      complete.add(binding);
    };

    for (const [key, entries] of this.bindings) {
      for (const binding of entries) {
        visit(key, binding);
      }
    }
  }
}

function hasBindingKind(value: unknown): value is IServiceAlias<unknown> | IServiceFactory<unknown> {
  return typeof value === 'object' && value !== null && BindingKind in value;
}

interface IRegistration {
  readonly read: Effect.Effect<unknown>;
  resolving: boolean;
}

export class EffectServiceProvider implements IServiceProvider {
  private readonly scope = Scope.makeUnsafe();
  private readonly registrations = new Map<ServiceKey, IRegistration[]>();
  private closed = false;

  constructor(bindings: ReadonlyMap<ServiceKey, readonly IBinding[]>) {
    let id = 0;

    for (const [key, entries] of bindings) {
      this.registrations.set(
        key,
        entries.map(binding => {
          const tag = Context.Service<unknown>(`@cloudbeaver/core-di/binding/${id++}/${key.name}`);
          const acquire = Effect.sync(() => binding.create(...binding.dependencies().map(dependency => this.getService(dependency))));
          const layer = Layer.effect(tag, binding.owned ? Effect.acquireRelease(acquire, releaseService) : acquire);
          const read = Layer.buildWithScope(layer, this.scope).pipe(Effect.map(context => Context.get(context, tag)));

          return { read: Effect.runSync(Effect.cached(read)), resolving: false };
        }),
      );
    }
  }

  getService<T>(key: ServiceType<T>): T {
    this.assertOpen();

    if ((key as ServiceKey) === IServiceProvider) {
      return this as unknown as T;
    }

    const registration = this.registrations.get(key)?.at(-1);

    if (!registration) {
      throw new Error(`No service of type "${key.name}" is registered`);
    }

    return this.read(key, registration) as T;
  }

  getServices<T>(key: ServiceType<T>): T[] {
    this.assertOpen();

    return this.registrations.get(key)?.map(registration => this.read(key, registration) as T) ?? [];
  }

  async close(): Promise<void> {
    try {
      await Effect.runPromise(Scope.close(this.scope, Exit.void));
    } finally {
      this.closed = true;
    }
  }

  private read(key: ServiceKey, registration: IRegistration): unknown {
    if (registration.resolving) {
      throw new Error(`Circular service dependency: ${key.name}`);
    }

    registration.resolving = true;

    try {
      return Effect.runSync(registration.read);
    } finally {
      registration.resolving = false;
    }
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('Application services are closed');
    }
  }
}

function releaseService(value: unknown): Effect.Effect<void> {
  if (typeof value !== 'object' || value === null) {
    return Effect.void;
  }

  const service = value as Partial<AsyncDisposable & Disposable> & { dispose?: () => void | Promise<void> };
  const dispose = service[Symbol.asyncDispose] ?? service[Symbol.dispose] ?? service.dispose;

  return typeof dispose === 'function'
    ? Effect.promise(async () => {
        await dispose.call(service);
      })
    : Effect.void;
}
