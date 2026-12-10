/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { Disposer, Scope } from './scope.js';

const disposeSymbol: typeof Symbol.dispose =
  typeof Symbol.dispose === 'symbol' ? Symbol.dispose : (Symbol.for('Symbol.dispose') as unknown as typeof Symbol.dispose);

const asyncDisposeSymbol: typeof Symbol.asyncDispose =
  typeof Symbol.asyncDispose === 'symbol' ? Symbol.asyncDispose : (Symbol.for('Symbol.asyncDispose') as unknown as typeof Symbol.asyncDispose);

/**
 * Execution stage for lifecycle services:
 * - `'preload'` runs completely (`register` -> `load` -> `start`) before `'main'` starts
 *   (replaces CloudBeaver's `IPreloadService`).
 * - `'main'` is the standard application stage (replaces CloudBeaver's `Bootstrap`).
 */
export type LifecycleStage = 'preload' | 'main';

/**
 * Current lifecycle status of a `Container`.
 */
export type LifecycleStatus =
  | 'idle'
  | 'preloading'
  | 'registering'
  | 'registered'
  | 'loading'
  | 'starting'
  | 'ready'
  | 'disposing'
  | 'disposed'
  | 'failed';

/**
 * Duck-typed interface for any service that cleans up resources on container teardown.
 */
export interface IDisposableLike {
  dispose(): void | Promise<void>;
}

export type DisposableLike = IDisposableLike;

/**
 * Interface for CloudBeaver-style lifecycle services.
 * Services participate in container lifecycle (`register` -> `load` -> `start`) when
 * they extend `Bootstrap` / `PreloadBootstrap`, are created with `Layer.effect`,
 * or explicitly declare `lifecycleStage: 'preload' | 'main'`.
 */
export interface ILifecycleService extends Partial<IDisposableLike> {
  readonly lifecycleStage: LifecycleStage;
  /** Phase 1: early registration of handlers, menus, actions, routes, or settings. */
  register?(scope: Scope): void | Promise<void>;
  /** Phase 2: async initialization (runs DAG-parallel by default after all `register()` finish). */
  load?(scope: Scope): void | Promise<void>;
  /** Phase 3 (optional): kick off background work after all `load()` finish. */
  start?(scope: Scope): void | Promise<void>;
}

export type LifecycleService = ILifecycleService;

/**
 * Base class for services holding subscriptions, reactions, timers, or event listeners.
 */
export abstract class Disposable implements IDisposableLike {
  private readonly _disposers: Disposer[] = [];
  private _disposed = false;

  get isDisposed(): boolean {
    return this._disposed;
  }

  /**
   * Registers a cleanup callback (e.g. MobX reaction disposer or event unsubscribe)
   * that runs automatically in LIFO order when `dispose()` is called.
   */
  protected addDisposer(disposer: Disposer): void {
    if (this._disposed) {
      disposer();
      return;
    }

    this._disposers.push(disposer);
  }

  /**
   * Runs all registered disposers in reverse (LIFO) order.
   * Subclasses overriding `dispose()` should call `super.dispose()`.
   */
  dispose(): void | Promise<void> {
    if (this._disposed) {
      return;
    }

    this._disposed = true;

    const errors: unknown[] = [];
    const pending: Promise<unknown>[] = [];

    for (let i = this._disposers.length - 1; i >= 0; i--) {
      const fn = this._disposers[i];

      if (!fn) {
        continue;
      }

      try {
        const result = fn();

        if (isPromiseLike(result)) {
          pending.push(
            Promise.resolve(result).catch(err => {
              errors.push(err);
            }),
          );
        }
      } catch (err) {
        errors.push(err);
      }
    }

    this._disposers.length = 0;

    if (pending.length > 0) {
      return Promise.all(pending).then(() => {
        rethrowDisposeErrors(errors);
      });
    }

    rethrowDisposeErrors(errors);
  }

  [disposeSymbol](): void {
    void this.dispose();
  }

  async [asyncDisposeSymbol](): Promise<void> {
    await this.dispose();
  }
}

/**
 * CloudBeaver-style `Bootstrap` base class (runs in the `'main'` lifecycle stage).
 */
export abstract class Bootstrap extends Disposable implements LifecycleService {
  readonly lifecycleStage: LifecycleStage = 'main';

  register(scope: Scope): void | Promise<void> {
    void scope;
  }

  load(scope: Scope): void | Promise<void> {
    void scope;
  }
}

/**
 * Preload-stage `Bootstrap` base class (replaces `IPreloadService`).
 * Its `register()` and `load()` complete before any `'main'` stage `Bootstrap` runs.
 */
export abstract class PreloadBootstrap extends Bootstrap {
  override readonly lifecycleStage: LifecycleStage = 'preload';
}

export function isDisposableLike(value: unknown): value is DisposableLike {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>)['dispose'] === 'function';
}

export function isLifecycleService(value: unknown): value is ILifecycleService {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const obj = value as Record<string, unknown>;
  const stage = obj['lifecycleStage'];

  if (stage !== 'preload' && stage !== 'main') {
    return false;
  }

  return typeof obj['register'] === 'function' || typeof obj['load'] === 'function' || typeof obj['start'] === 'function';
}

export function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function rethrowDisposeErrors(errors: unknown[]): void {
  if (errors.length === 1) {
    throw errors[0];
  }

  if (errors.length > 1) {
    throw new AggregateError(errors, 'Multiple errors occurred while disposing service.');
  }
}
