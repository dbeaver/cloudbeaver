/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { DIError } from './errors.js';
import type { IBuildContext } from './layer.js';
import type { Scope } from './scope.js';
import { optional, type AnyMultiServiceTag, type AnyServiceId, type MultiServiceItem, type ServiceType } from './service.js';

const contextStack: IBuildContext[] = [];

/** @internal */
export function runInBuildContext<T>(ctx: IBuildContext, fn: () => T): T {
  contextStack.push(ctx);

  try {
    return fn();
  } finally {
    contextStack.pop();
  }
}

function getCurrentBuildContext(caller: string): IBuildContext {
  const ctx = contextStack[contextStack.length - 1];

  if (ctx === undefined) {
    throw new DIError(`${caller}() can only be called during service construction inside a DI Container (class field initializer or constructor).`);
  }

  return ctx;
}

/**
 * Resolves a required service inside a class field initializer or constructor
 * while the service is being constructed by a `Container`.
 *
 * Participates fully in circular dependency detection, DAG-parallel `load()`,
 * child container scoping, `Layer.mock()`, `Layer.override()`, and `container.inspect()`.
 */
export function inject<S extends AnyServiceId>(service: S): ServiceType<S> {
  return getCurrentBuildContext('inject').resolve(service);
}

/**
 * Resolves an optional service (`T | undefined`) inside a class field initializer or constructor.
 */
export function injectOptional<S extends AnyServiceId>(service: S): ServiceType<S> | undefined {
  return getCurrentBuildContext('injectOptional').resolve(optional(service));
}

/**
 * Resolves all items contributed to a `MultiServiceTag` inside a class field initializer or constructor.
 */
export function injectAll<M extends AnyMultiServiceTag>(multiService: M): readonly MultiServiceItem<M>[] {
  return getCurrentBuildContext('injectAll').resolve(multiService);
}

/**
 * Returns the active `Scope` for registering LIFO cleanup callbacks (`injectScope().onDispose(...)`)
 * directly inside a service's field initializer or constructor.
 */
export function injectScope(): Scope {
  return getCurrentBuildContext('injectScope').scope;
}
