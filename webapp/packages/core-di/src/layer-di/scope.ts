/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ContainerDisposedError } from './errors.js';

export type Disposer = () => unknown;

/** `Symbol.dispose`, or a registered stand-in on runtimes without it. */
export const disposeSymbol: typeof Symbol.dispose =
  typeof Symbol.dispose === 'symbol' ? Symbol.dispose : (Symbol.for('Symbol.dispose') as unknown as typeof Symbol.dispose);

export const asyncDisposeSymbol: typeof Symbol.asyncDispose =
  typeof Symbol.asyncDispose === 'symbol' ? Symbol.asyncDispose : (Symbol.for('Symbol.asyncDispose') as unknown as typeof Symbol.asyncDispose);

/**
 * Runs cleanup callbacks in reverse registration order when disposed.
 */
export class Scope {
  private readonly disposers: Disposer[] = [];
  private disposed = false;

  get isDisposed(): boolean {
    return this.disposed;
  }

  onDispose(disposer: Disposer): void {
    if (this.disposed) {
      throw new ContainerDisposedError('register a disposer');
    }

    this.disposers.push(disposer);
  }

  /**
   * Runs all disposers, even if some throw, then rethrows the errors.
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
    throwDisposeErrors(errors, 'scope');
  }

  /**
   * Like `dispose()`, but waits for each disposer before running the next one.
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
    throwDisposeErrors(errors, 'scope');
  }

  [disposeSymbol](): void {
    this.dispose();
  }

  async [asyncDisposeSymbol](): Promise<void> {
    await this.disposeAsync();
  }
}

/** Throws the single error as is, or several errors as an `AggregateError`. */
export function throwDisposeErrors(errors: readonly unknown[], subject: string): void {
  if (errors.length === 1) {
    throw errors[0];
  }

  if (errors.length > 1) {
    throw new AggregateError(errors, `Multiple errors occurred while disposing ${subject}.`);
  }
}
