/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Layer } from 'effect';

import type { AppRestart, AppRuntime } from './App.js';
import type { ServiceBindings } from './ServiceBindings.js';
import type { LegacyServices } from './LegacyServices.js';

export type SingleServiceType<T, TArgs extends unknown[] = any[]> = abstract new (...args: TArgs) => T;
export type ServiceType<T> = SingleServiceType<T>;

export interface IModule {
  readonly name: string;
  readonly allowOverride?: boolean;
  // Compose all dependencies except the services supplied by App before contributing.
  readonly effectLayer?: Layer.Layer<never, unknown, LegacyServices | AppRestart | AppRuntime>;
  configure(services: ServiceBindings): void | Promise<void>;
}

export class ModuleRegistry {
  private static readonly modules = new Map<string, IModule>();

  static [Symbol.iterator](): IterableIterator<IModule> {
    return this.modules.values();
  }

  static add(module: IModule): IModule {
    if (this.modules.has(module.name) && !module.allowOverride) {
      throw new Error(`Module ${module.name} is already added.`);
    }

    this.modules.set(module.name, module);
    return module;
  }
}

const dependencies = new WeakMap<SingleServiceType<unknown>, () => readonly ServiceType<unknown>[]>();

/** Compatibility metadata for class-based callers. Instances are built and released by Effect layers. */
export function injectable(resolve: () => readonly ServiceType<unknown>[] = () => []) {
  return <T extends SingleServiceType<unknown>>(service: T): T => {
    dependencies.set(service, resolve);

    return service;
  };
}

export function getServiceDependencies(service: SingleServiceType<unknown>): readonly ServiceType<unknown>[] {
  return dependencies.get(service)?.() ?? [];
}

export function createService<T>(
  name: string,
): T extends (...args: infer A) => infer R ? new (...args: A) => R : T extends SingleServiceType<unknown> ? T : new () => T {
  return { name } as ReturnType<typeof createService<T>>;
}

export const BindingKind = Symbol('core-di/BindingKind');

export interface IServiceFactory<T> {
  readonly [BindingKind]: 'factory';
  readonly dependencies: readonly ServiceType<unknown>[];
  readonly create: (...args: any[]) => T;
}

export interface IServiceAlias<T> {
  readonly [BindingKind]: 'alias';
  readonly target: ServiceType<T>;
}

type ServiceArguments<T extends readonly ServiceType<unknown>[]> = { [K in keyof T]: T[K] extends ServiceType<infer S> ? S : never };

/** A compatibility adapter. The Effect layer, not the class binding, owns the returned service. */
export function factory<T, A extends readonly ServiceType<unknown>[]>(
  create: (...args: ServiceArguments<A>) => T,
  ...dependencies: A
): IServiceFactory<T> {
  return { [BindingKind]: 'factory', dependencies, create };
}

export function proxy<T>(target: ServiceType<T>): IServiceAlias<T> {
  return { [BindingKind]: 'alias', target };
}
