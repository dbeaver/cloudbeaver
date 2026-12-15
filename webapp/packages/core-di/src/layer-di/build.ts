/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInBuildContext } from './context.js';
import { CircularDependencyError, ServiceNotFoundError } from './errors.js';
import type { IBuildContext } from './layer.js';
import { isDisposableLike, isLifecycleService, type LifecycleStage } from './lifecycle.js';
import type { Scope } from './scope.js';
import {
  formatServiceId,
  isMultiServiceTag,
  isOptionalDep,
  type AnyDepSpec,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type ServiceType,
} from './service.js';

export type Thunk = () => unknown;

/** Where a service being built looks up its dependencies. */
export interface IEnvResolver {
  readonly resolveSingle: (token: AnyServiceId) => Thunk | undefined;
  readonly resolveMulti: (token: AnyMultiServiceTag) => ReadonlyMap<symbol, Thunk>;
}

/** A service that is currently being built. Used for cycle detection and to collect its dependencies. */
export interface IStackEntry {
  readonly id: symbol;
  readonly token: AnyServiceId | AnyMultiServiceTag;
  depInstances: unknown[] | null;
  depNames: string[] | null;
}

/** A built instance that takes part in the lifecycle, inspection or disposal. */
export interface IInstanceRecord {
  registered?: boolean;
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

/** The per-container state that building services writes to. */
export interface IBuildState {
  readonly scope: Scope;
  readonly stack: IStackEntry[];
  readonly records: IInstanceRecord[];
  readonly seenInstances: Set<unknown>;
  readonly autoDispose: boolean;
}

export interface IBuildTarget {
  readonly id: symbol;
  readonly token: AnyServiceId | AnyMultiServiceTag;
  /** Name used in error messages and in `inspect()`. */
  readonly name: string;
  readonly build: (ctx: IBuildContext) => unknown;
}

export interface IBuiltInstance {
  readonly instance: unknown;
  readonly frame: IStackEntry;
  readonly constructMs: number;
}

export interface ITrackOptions {
  readonly name: string;
  readonly overridden: boolean;
  /** Defaults to the instance's own `lifecycleStage`, or `'main'`. */
  readonly stage?: LifecycleStage;
  /** Record only instances with lifecycle hooks or `dispose()`, for example to skip plain contributed values. */
  readonly onlyManaged?: boolean;
}

const EMPTY_ARRAY: readonly never[] = Object.freeze([]);

export function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/**
 * Runs `target.build` with `inject()` available. Throws `CircularDependencyError`
 * if the target is already being built further up the stack.
 */
export function buildTarget(state: IBuildState, target: IBuildTarget, env: IEnvResolver): IBuiltInstance {
  const cycleStart = state.stack.findIndex(entry => entry.id === target.id);

  if (cycleStart !== -1) {
    throw new CircularDependencyError([...state.stack.slice(cycleStart).map(entry => entry.token), target.token]);
  }

  const frame: IStackEntry = { id: target.id, token: target.token, depInstances: null, depNames: null };

  state.stack.push(frame);

  try {
    const startedAt = nowMs();
    const buildCtx: IBuildContext = {
      scope: state.scope,
      resolve: createDepResolver(env, target.name, frame),
    };

    const instance = runInBuildContext(buildCtx, () => target.build(buildCtx));

    return { instance, frame, constructMs: nowMs() - startedAt };
  } finally {
    state.stack.pop();
  }
}

/**
 * Records a built instance for the lifecycle and `inspect()`, and schedules its `dispose()`.
 * An instance shared by several tokens is tracked once.
 */
export function trackInstance(state: IBuildState, built: IBuiltInstance, options: ITrackOptions): void {
  const { instance } = built;

  if (instance === null || (typeof instance !== 'object' && typeof instance !== 'function') || state.seenInstances.has(instance)) {
    return;
  }

  state.seenInstances.add(instance);

  if (!options.onlyManaged || isLifecycleService(instance) || isDisposableLike(instance)) {
    state.records.push({
      name: options.name,
      instance,
      stage: options.stage ?? (isLifecycleService(instance) && instance.lifecycleStage === 'preload' ? 'preload' : 'main'),
      depInstances: built.frame.depInstances ?? EMPTY_ARRAY,
      depNames: built.frame.depNames ?? EMPTY_ARRAY,
      overridden: options.overridden,
      timings: { constructMs: built.constructMs },
    });
  }

  if (state.autoDispose && isDisposableLike(instance)) {
    state.scope.onDispose(() => instance.dispose());
  }
}

function addDepInstance(frame: IStackEntry, instance: unknown): void {
  frame.depInstances ??= [];

  if (!frame.depInstances.includes(instance)) {
    frame.depInstances.push(instance);
  }
}

function addDepName(frame: IStackEntry, name: string): void {
  frame.depNames ??= [];

  if (!frame.depNames.includes(name)) {
    frame.depNames.push(name);
  }
}

function createDepResolver(env: IEnvResolver, ownerName: string, frame: IStackEntry): IBuildContext['resolve'] {
  return <D extends AnyDepSpec>(dep: D): ServiceType<D> => {
    if (isOptionalDep(dep)) {
      const thunk = env.resolveSingle(dep.service);

      if (thunk === undefined) {
        return undefined as ServiceType<D>;
      }

      const value = thunk();
      addDepInstance(frame, value);
      addDepName(frame, formatServiceId(dep.service));

      return value as ServiceType<D>;
    }

    if (isMultiServiceTag(dep)) {
      const items: unknown[] = [];

      for (const thunk of env.resolveMulti(dep).values()) {
        const value = thunk();
        // A parent container passes its whole `getAll()` result, which is a frozen array.
        const values = Array.isArray(value) && Object.isFrozen(value) ? value : [value];

        for (const item of values) {
          items.push(item);
          addDepInstance(frame, item);
        }
      }

      addDepName(frame, dep.id);

      return Object.freeze(items) as ServiceType<D>;
    }

    const thunk = env.resolveSingle(dep);

    if (thunk === undefined) {
      throw new ServiceNotFoundError(dep, `required while building "${ownerName}"`);
    }

    const value = thunk();
    addDepInstance(frame, value);
    addDepName(frame, formatServiceId(dep));

    return value as ServiceType<D>;
  };
}
