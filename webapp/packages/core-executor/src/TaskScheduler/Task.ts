/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable, observable, untracked } from 'mobx';

import type { ITask, ITaskCancellationObservation, ITaskStatusObservation } from './ITask.js';

export class Task<TValue> implements ITask<TValue> {
  private _cancelled = false;
  private _executing = false;

  get cancelled(): boolean {
    return this._cancelled;
  }

  set cancelled(value: boolean) {
    if (this._cancelled !== value) {
      this._cancelled = value;
      this.notifyListeners(this.cancellationListeners);
      this.statusChanged();
    }
  }

  get executing(): boolean {
    return this._executing;
  }

  set executing(value: boolean) {
    if (this._executing !== value) {
      this._executing = value;
      this.statusChanged();
    }
  }

  get cancellable(): boolean {
    if (this.cancelled || (this.externalCancel === undefined && this.executing)) {
      return false;
    }

    if (this.externalCancel !== undefined) {
      return true;
    }

    if (this.sourcePromise instanceof Task) {
      return this.sourcePromise.cancellable;
    }

    return false;
  }

  private resolve!: (value: TValue) => void;
  private reject!: (reason?: any) => void;
  private readonly innerPromise: Promise<TValue>;
  private sourcePromise: Promise<TValue> | null;
  private cancellationListeners?: Set<() => void>;
  private statusListeners?: Set<() => void>;
  private statusSource?: Task<TValue>;
  private releaseStatusSource?: () => void;

  readonly cancellationObservation: ITaskCancellationObservation = {
    getSnapshot: () => untracked(() => this.cancelled),
    subscribe: listener => {
      const listeners = (this.cancellationListeners ??= new Set());
      const subscription = () => listener();
      listeners.add(subscription);

      return () => listeners.delete(subscription);
    },
  };

  readonly statusObservation: ITaskStatusObservation = {
    getCancellable: () => untracked(() => this.cancellable),
    getCancelled: this.cancellationObservation.getSnapshot,
    subscribe: listener => {
      const listeners = (this.statusListeners ??= new Set());
      const subscription = () => listener();
      listeners.add(subscription);
      this.bindStatusSource();

      return () => {
        listeners.delete(subscription);
        this.bindStatusSource();
      };
    },
  };

  get [Symbol.toStringTag](): string {
    return 'Task';
  }

  constructor(
    readonly task: () => Promise<TValue>,
    private readonly externalCancel?: () => Promise<void> | void,
  ) {
    this.innerPromise = new Promise((resolve, reject) => {
      this.reject = reject;
      this.resolve = resolve;
    });

    this.sourcePromise = null;

    makeObservable<this, '_cancelled' | '_executing' | 'sourcePromise'>(this, {
      cancellable: computed,
      _cancelled: observable,
      _executing: observable,
      sourcePromise: observable.ref,
    });
  }

  then<TResult1 = TValue, TResult2 = never>(
    onfulfilled?: ((value: TValue) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): ITask<TResult1 | TResult2> {
    let cancel = this.cancel.bind(this);

    return new Task(
      async () => {
        const value = await this.innerPromise;

        const task = onfulfilled?.(value);

        if (task instanceof Task) {
          cancel = async () => {
            await task.cancel();
            await this.cancel();
          };
        }

        return (await task) as TResult1;
      },
      () => cancel(),
    )
      .run()
      .catch(onrejected);
  }

  catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null): ITask<TValue | TResult> {
    return new Task(
      async () => {
        try {
          return await this.innerPromise;
        } catch (exception: any) {
          if (onrejected) {
            return await onrejected(exception);
          }

          throw exception;
        }
      },
      () => this.cancel(),
    ).run();
  }

  finally(onfinally?: (() => void) | null): ITask<TValue> {
    return new Task(
      async () => {
        try {
          return await this.innerPromise;
        } finally {
          onfinally?.();
        }
      },
      () => this.cancel(),
    ).run();
  }

  run(): this {
    if (this.cancelled) {
      return this;
    }

    if (this.executing) {
      throw new Error('Task already executing');
    }

    this.executing = true;

    this.sourcePromise = this.task();
    this.statusChanged();
    this.sourcePromise
      .then(value => this.resolve(value))
      .catch(reason => this.reject(reason))
      .finally(() => {
        this.executing = false;
        this.sourcePromise = null;
        this.statusChanged();
      });

    return this;
  }

  async cancel(): Promise<void> {
    if (this.cancelled) {
      return;
    }

    this.cancelled = true;

    if (!this.executing) {
      this.reject(new Error('Task was cancelled'));
      return;
    }

    if (this.externalCancel) {
      await this.externalCancel();
    }

    if (this.sourcePromise instanceof Task) {
      await this.sourcePromise.cancel();
    }
  }

  private statusChanged(): void {
    this.bindStatusSource();
    this.notifyListeners(this.statusListeners);
  }

  private bindStatusSource(): void {
    const source = this.statusListeners?.size
      ? untracked(() => {
          if (!this.cancelled && !this.executing && this.externalCancel === undefined && this.sourcePromise instanceof Task) {
            return this.sourcePromise as Task<TValue>;
          }

          return undefined;
        })
      : undefined;

    if (source !== this.statusSource) {
      this.releaseStatusSource?.();
      this.statusSource = source;
      this.releaseStatusSource = source?.statusObservation.subscribe(() => {
        if (this.statusSource === source) {
          this.notifyListeners(this.statusListeners);
        }
      });
    }
  }

  private notifyListeners(listeners: Set<() => void> | undefined): void {
    if (!listeners?.size) {
      return;
    }

    const entered = [...listeners];

    queueMicrotask(() => {
      for (const listener of entered) {
        if (listeners.has(listener)) {
          try {
            listener();
          } catch (error) {
            console.error(error);
          }
        }
      }
    });
  }
}
