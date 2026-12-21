/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import { injectable } from '@cloudbeaver/core-di';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { uuid } from '@cloudbeaver/core-utils';

import type { ITaskDescriptor, ITaskDescriptorOptions } from './ITaskDescriptor.js';

@injectable()
export class TaskManagerService {
  get pendingTasks(): ITaskDescriptor[] {
    return this.queue.value.filter(task => !task.fulfilled);
  }

  readonly onDataUpdate: ISyncExecutor = new SyncExecutor();
  private readonly queue = AtomRef.make<readonly ITaskDescriptor[]>([]);
  private retired = false;

  dispose(): void {
    this.retired = true;
    this.queue.set([]);
  }

  register(task: ITaskDescriptorOptions): void {
    if (this.retired) {
      return;
    }

    const taskDescriptor: ITaskDescriptor = { id: uuid(), fulfilled: false, exception: undefined, ...task };

    taskDescriptor.task
      .finally(() => {
        taskDescriptor.fulfilled = true;
      })
      .catch(error => {
        taskDescriptor.exception = error;
      })
      .then(() => {
        this.remove(taskDescriptor);
      });

    this.queue.set([...this.queue.value, taskDescriptor]);
    this.onDataUpdate.execute();
  }

  private remove(task: ITaskDescriptor): void {
    if (!this.retired && this.queue.value.includes(task)) {
      this.queue.set(this.queue.value.filter(entry => entry !== task));
      this.onDataUpdate.execute();
    }
  }
}
