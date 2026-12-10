/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ContainerDisposedError } from './errors.js';

export type Disposer = () => unknown;

const disposeSymbol: typeof Symbol.dispose =
  typeof Symbol.dispose === 'symbol' ? Symbol.dispose : (Symbol.for('Symbol.dispose') as unknown as typeof Symbol.dispose);

const asyncDisposeSymbol: typeof Symbol.asyncDispose =
  typeof Symbol.asyncDispose === 'symbol' ? Symbol.asyncDispose : (Symbol.for('Symbol.asyncDispose') as unknown as typeof Symbol.asyncDispose);

/**
 * Manages resource cleanup callbacks in LIFO (reverse acquisition) order,
 * similar to Effect's `Scope`.
 */
export class Scope {
  private readonly disposers: Disposer[] = [];
  private disposed = false;

  get isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Registers a cleanup function to run when the container/scope is disposed.
   */
  onDispose(disposer: Disposer): void {
    if (this.disposed) {
      throw new ContainerDisposedError('register a disposer');
    }

    this.disposers.push(disposer);
  }

  /**
   * Synchronously runs all registered disposers in reverse order (LIFO).
   */
  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    const errors: unknown[] = [];

    for (let i = this.disposers.length - 1; i >= 0; i--) {
      const fn = this.disposers[i];

      if (!fn) {
        continue;
      }

      try {
        fn();
      } catch (error) {
        errors.push(error);
      }
    }

    this.disposers.length = 0;

    if (errors.length === 1) {
      throw errors[0];
    }

    if (errors.length > 1) {
      throw new AggregateError(errors, 'Multiple errors occurred while disposing scope.');
    }
  }

  /**
   * Asynchronously runs all registered disposers in reverse order (LIFO),
   * awaiting any returned promises.
   */
  async disposeAsync(): Promise<void> {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    const errors: unknown[] = [];

    for (let i = this.disposers.length - 1; i >= 0; i--) {
      const fn = this.disposers[i];

      if (!fn) {
        continue;
      }

      try {
        await fn();
      } catch (error) {
        errors.push(error);
      }
    }

    this.disposers.length = 0;

    if (errors.length === 1) {
      throw errors[0];
    }

    if (errors.length > 1) {
      throw new AggregateError(errors, 'Multiple errors occurred while disposing scope.');
    }
  }

  [disposeSymbol](): void {
    this.dispose();
  }

  async [asyncDisposeSymbol](): Promise<void> {
    await this.disposeAsync();
  }
}
