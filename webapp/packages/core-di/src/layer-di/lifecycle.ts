/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { asyncDisposeSymbol, disposeSymbol, throwDisposeErrors, type Disposer, type Scope } from './scope.js';

/**
 * All `'preload'` services finish `register()`, `load()` and `start()` before any `'main'` service starts.
 */
export type LifecycleStage = 'preload' | 'main';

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

export interface IDisposableLike {
  dispose(): void | Promise<void>;
}

export type DisposableLike = IDisposableLike;

/**
 * A service whose hooks the container calls on start. Any service with `lifecycleStage`
 * and at least one hook qualifies, including `Bootstrap` subclasses and `Layer.effect()`.
 */
export interface ILifecycleService extends Partial<IDisposableLike> {
  readonly lifecycleStage: LifecycleStage;
  /** Called first. Register handlers, menus, actions, routes or settings here. */
  register?(scope: Scope): void | Promise<void>;
  /** Called after `register()` of every service in the stage. Load data here. */
  load?(scope: Scope): void | Promise<void>;
  /** Called after `load()` of every service in the stage. Not called on `Bootstrap` subclasses. */
  start?(scope: Scope): void | Promise<void>;
}

export type LifecycleService = ILifecycleService;

/**
 * Base class for services that need cleanup: collects disposers and runs them on `dispose()`.
 */
export abstract class Disposable implements IDisposableLike {
  private readonly _disposers: Disposer[] = [];
  private _disposed = false;

  get isDisposed(): boolean {
    return this._disposed;
  }

  /**
   * Runs `disposer` on `dispose()`, or right away if the service is already disposed.
   */
  protected addDisposer(disposer: Disposer): void {
    if (this._disposed) {
      disposer();
      return;
    }

    this._disposers.push(disposer);
  }

  /**
   * Runs the disposers in reverse order. Subclasses that override it must call `super.dispose()`.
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
        throwDisposeErrors(errors, 'service');
      });
    }

    throwDisposeErrors(errors, 'service');
  }

  [disposeSymbol](): void {
    void this.dispose();
  }

  async [asyncDisposeSymbol](): Promise<void> {
    await this.dispose();
  }
}

/**
 * Base class for services that run in the `'main'` stage.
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
 * A `Bootstrap` that runs in the `'preload'` stage.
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
  return (typeof value === 'object' || typeof value === 'function') && value !== null && typeof (value as { then?: unknown }).then === 'function';
}
