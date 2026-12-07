/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { untracked } from 'mobx';

import type { ITask } from '@cloudbeaver/core-executor';

import type { IDatabaseTaskStatus, IDatabaseTaskStatusObservation } from './IDatabaseDataSource.js';

export class DatabaseTaskStatus implements IDatabaseTaskStatusObservation {
  private readonly listeners = new Set<() => void>();
  private snapshot?: IDatabaseTaskStatus;
  private binding?: { task: ITask<unknown>; release?: () => void };
  private queued = false;
  private retired = false;

  constructor(
    private readonly readTask: () => ITask<unknown> | null,
    private readonly readLoading: () => boolean | undefined,
  ) {}

  readonly getLoading = (): boolean | undefined => untracked(this.readLoading);

  readonly getSnapshot = (): IDatabaseTaskStatus => {
    const task = untracked(this.readTask);
    const canCancel = task?.statusObservation?.getCancellable() ?? task?.cancellable ?? false;
    const cancelled = task?.statusObservation?.getCancelled() ?? task?.cancellationObservation?.getSnapshot() ?? task?.cancelled ?? false;

    if (this.snapshot?.task !== task || this.snapshot.canCancel !== canCancel || this.snapshot.cancelled !== cancelled) {
      this.snapshot = { task, canCancel, cancelled };
    }

    return this.snapshot;
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.retired && !this.getLoading()) {
      return () => {};
    }

    const subscription = () => listener();
    this.listeners.add(subscription);
    this.bindTask();

    return () => {
      this.listeners.delete(subscription);
      this.bindTask();

      if (this.listeners.size === 0) {
        this.snapshot = undefined;
      }
    };
  };

  taskChanged(): void {
    if (this.listeners.size === 0) {
      this.snapshot = undefined;
    }

    this.bindTask();
    this.notify();
  }

  retire(): void {
    this.retired = true;
    this.bindTask();
    this.notify();
  }

  private bindTask(): void {
    const task = !this.retired && this.listeners.size ? untracked(this.readTask) : null;

    if (task === (this.binding?.task ?? null)) {
      return;
    }

    const previous = this.binding;
    const binding: typeof this.binding = task ? { task } : undefined;
    this.binding = binding;
    previous?.release?.();

    if (binding) {
      const observation = binding.task.statusObservation ?? binding.task.cancellationObservation;
      binding.release = observation?.subscribe(() => {
        if (this.binding === binding && untracked(this.readTask) === binding.task) {
          this.notify();
        }
      });
    }
  }

  private notify(): void {
    if (this.queued || this.listeners.size === 0) {
      return;
    }

    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;

      for (const listener of [...this.listeners]) {
        if (this.listeners.has(listener)) {
          try {
            listener();
          } catch (error) {
            console.error(error);
          }
        }
      }

      if (this.retired && !this.getLoading()) {
        this.listeners.clear();
        this.snapshot = undefined;
      }
    });
  }
}
