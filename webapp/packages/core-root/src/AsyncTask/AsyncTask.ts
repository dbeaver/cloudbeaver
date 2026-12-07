/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { type AsyncTaskInfo, ServerInternalError, type WsAsyncTaskInfo } from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';
import { Deferred, Effect, Semaphore } from 'effect';

export interface IAsyncTaskSnapshot {
  readonly cancelled: boolean;
  readonly info: AsyncTaskInfo | null;
  readonly updating: boolean;
}

export class AsyncTask {
  get cancelled(): boolean {
    return this.snapshot.cancelled;
  }

  get info(): AsyncTaskInfo | null {
    return this.snapshot.info;
  }

  get pending(): boolean {
    return this.snapshot.info?.running || this.snapshot.updating;
  }

  get promise(): Promise<AsyncTaskInfo> {
    return (this.innerPromise ??= Effect.runPromise(Deferred.await(this.completion)));
  }

  get id(): string {
    return this._id;
  }

  readonly onStatusChange: ISyncExecutor<AsyncTaskInfo>;

  readonly getSnapshot = (): IAsyncTaskSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  };

  private readonly _id = uuid();
  private readonly completion = Deferred.makeUnsafe<AsyncTaskInfo, Error>();
  private readonly updates = Semaphore.makeUnsafe(1);
  private readonly listeners = new Set<() => void>();
  private snapshot: IAsyncTaskSnapshot = { cancelled: false, info: null, updating: false };
  private innerPromise?: Promise<AsyncTaskInfo>;
  private initPromise: Promise<void> | null = null;

  constructor(
    private readonly init: () => Promise<AsyncTaskInfo>,
    private readonly cancel: (id: string) => Promise<void>,
    private readonly admitAcknowledgement?: (info: AsyncTaskInfo) => void,
  ) {
    this.onStatusChange = new SyncExecutor();
  }

  async run(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.withUpdateLane(() => this.refreshInfo(this.init, true));

    await this.initPromise;
  }

  updateInfoAsync(getter: (task: AsyncTask) => Promise<AsyncTaskInfo>, admitted: () => boolean): Promise<void> {
    // An early completion event can be replayed while its submission is still publishing the task ID.
    return this.withUpdateLane(async () => {
      const previous = this.info;

      if (!previous?.running || !admitted()) {
        return;
      }

      this.publish({ updating: true });

      try {
        const info = await getter(this);

        if (admitted() && !info.running) {
          this.updateInfo(info);
        }
      } catch (cause) {
        if (admitted()) {
          const failure = new Error('The task finished but its result could not be read', { cause });
          const info = { ...previous, running: false };
          this.publish({ info });
          Deferred.doneUnsafe(this.completion, Effect.fail(failure));
          this.onStatusChange.execute(info);
        }
      } finally {
        this.publish({ updating: false });
      }
    });
  }

  private withUpdateLane(update: () => Promise<void>): Promise<void> {
    return Effect.runPromise(this.updates.withPermit(Effect.tryPromise({ try: update, catch: cause => cause })));
  }

  private async refreshInfo(getter: (task: AsyncTask) => Promise<AsyncTaskInfo>, init: boolean): Promise<void> {
    this.publish({ updating: true });

    try {
      if (this.cancelled && init) {
        throw new Error('Task was cancelled');
      }

      const info = await getter(this);
      this.admitAcknowledgement?.(info);
      this.updateInfo(info);

      if (init && this.cancelled) {
        await this.cancelTask();
      }
    } catch (cause) {
      if (this.info === null) {
        const error = cause instanceof Error ? cause : new Error('The task could not be started', { cause });
        Deferred.doneUnsafe(this.completion, Effect.fail(error));
      }

      throw cause;
    } finally {
      this.publish({ updating: false });
    }
  }

  async cancelAsync(): Promise<void> {
    if (this.cancelled) {
      return;
    }

    if (!this.pending) {
      throw new Error("Can't cancel finished task");
    }

    this.publish({ cancelled: true });

    try {
      await this.cancelTask();
    } catch (exception: any) {
      this.publish({ cancelled: false });
      throw exception;
    }
  }

  public updateStatus(info: WsAsyncTaskInfo): void {
    if (this.info?.running) {
      const taskInfo = { ...this.info, status: info.statusName };
      this.publish({ info: taskInfo });
      this.onStatusChange.execute(taskInfo);
    }
  }

  private updateInfo(info: AsyncTaskInfo): void {
    this.publish({ info });

    if (!info.running) {
      Deferred.doneUnsafe(this.completion, info.error ? Effect.fail(new ServerInternalError(info.error)) : Effect.succeed(info));
    }

    this.onStatusChange.execute(info);
  }

  private publish(change: Partial<IAsyncTaskSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };

    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  private async cancelTask(): Promise<void> {
    if (this.info) {
      await this.cancel(this.info.id);
    }
  }
}
