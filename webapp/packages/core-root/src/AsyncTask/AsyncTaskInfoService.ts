/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable, injectable } from '@cloudbeaver/core-di';
import { type AsyncTaskInfo, type WsAsyncTaskInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { EffectCompatibilityBootstrap } from '../Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '../Effect/lifecycle/EffectSession.js';
import { ServerEventId } from '../SessionEventSource.js';
import { AsyncTask } from './AsyncTask.js';
import { AsyncTaskApi } from './AsyncTaskApi.js';
import { AsyncTaskInfoEventHandler } from './AsyncTaskInfoEventHandler.js';
import { SessionTaskDirectory } from './SessionTaskDirectory.js';
import { toLegacyAsyncTaskInfo } from './toLegacyAsyncTaskInfo.js';
import { ExecutionContext, Executor, SyncExecutor, type IExecutor, type ISyncContextLoader, type ISyncExecutor } from '@cloudbeaver/core-executor';

export interface IBaseAsyncTaskEvent {
  id: string;
  taskId: string;
}

export interface ITaskEventAdmission {
  readonly task: AsyncTask;
  readonly signal: AbortSignal;
  readonly isCurrent: () => boolean;
}

export const taskEventAdmissionContext: ISyncContextLoader<ITaskEventAdmission | undefined, IBaseAsyncTaskEvent> = () => undefined;

@injectable(() => [EffectCompatibilityBootstrap, AsyncTaskInfoEventHandler])
export class AsyncTaskInfoService extends Disposable {
  readonly onExecuteEvent: IExecutor<IBaseAsyncTaskEvent>;
  readonly onTaskUpdated: ISyncExecutor<AsyncTask>;

  private readonly directories = new WeakMap<EffectSession, SessionTaskDirectory>();
  private readonly taskDirectories = new WeakMap<AsyncTask, SessionTaskDirectory>();
  private directory?: SessionTaskDirectory;
  private disposed = false;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
  ) {
    super();
    this.onExecuteEvent = new Executor();
    this.onTaskUpdated = new SyncExecutor();
  }

  private async updateTask(owner: SessionTaskDirectory, task: AsyncTask, data: WsAsyncTaskInfo) {
    if (data.running === false) {
      await task.updateInfoAsync(
        () => this.readInSession(owner.session, data.taskId, false),
        () => owner.byServerId(data.taskId) === task,
      );
    } else {
      task.updateStatus(data);
    }
  }

  private async handleEvent(owner: SessionTaskDirectory, data: IBaseAsyncTaskEvent) {
    const task = owner.byServerId(data.taskId);

    if (!task) {
      owner.buffer(data);
      return;
    }

    await this.executeEvent(owner, task, data);
  }

  override dispose(): void {
    this.disposed = true;
    this.directory?.close();
    this.directory = undefined;
  }

  create(getter: () => Promise<AsyncTaskInfo>, session = this.effects.applicationIfInitialized?.current): AsyncTask {
    return this.createWithSession(getter, session);
  }

  createWithSession(getter: (session: EffectSession) => Promise<AsyncTaskInfo>, session = this.effects.applicationIfInitialized?.current): AsyncTask {
    assertActiveTaskSession(session);
    return this.createInDirectory(() => getter(session), this.getDirectory(session));
  }

  private createInDirectory(getter: () => Promise<AsyncTaskInfo>, owner: SessionTaskDirectory, attachment?: string): AsyncTask {
    let buffered: readonly IBaseAsyncTaskEvent[] = [];
    const task: AsyncTask = new AsyncTask(
      () => {
        if (!owner.active) {
          throw new Error('The async task session is no longer active');
        }

        // An entered submission owns its acknowledgement even if the session retires while it is in flight.
        return getter();
      },
      id => this.cancelInSession(owner.session, id),
      info => {
        buffered = owner.acknowledge(info.id, task);
      },
    );

    this.taskDirectories.set(task, owner);
    const statusChanged = () => {
      if (!owner.active || owner.get(task.id) !== task) {
        return;
      }

      const replay = buffered;
      buffered = [];
      this.onTaskUpdated.execute(task);

      for (const event of replay) {
        void this.executeEvent(owner, task, event).catch(error => {
          if (owner.active) {
            console.error(error);
          }
        });
      }
    };

    task.onStatusChange.addHandler(statusChanged);
    const unsubscribeTask = task.subscribe(() => {
      const { info, updating } = task.getSnapshot();

      if (!info && updating) {
        owner.beginAcknowledgement(task);
      } else if (!updating) {
        owner.endAcknowledgement(task);
      }
    });

    owner.add(
      task,
      () => {
        unsubscribeTask();
        task.onStatusChange.removeHandler(statusChanged);
      },
      attachment,
    );

    if (attachment !== undefined) {
      owner.beginAcknowledgement(task);
    }

    owner.listen(
      () =>
        this.asyncTaskInfoEventHandler.on<IBaseAsyncTaskEvent>(event => {
          void this.handleEvent(owner, event).catch(error => {
            if (owner.active) {
              console.error(error);
            }
          });
        }),
      () => this.asyncTaskInfoEventHandler.acquireDemand(),
    );

    return task;
  }

  private async executeEvent(owner: SessionTaskDirectory, task: AsyncTask, event: IBaseAsyncTaskEvent): Promise<void> {
    if (owner.byServerId(event.taskId) !== task) {
      return;
    }

    switch (event.id) {
      case ServerEventId.CbSessionTaskInfoUpdated:
        await this.updateTask(owner, task, event as WsAsyncTaskInfo);
        break;
      default: {
        const scope = new ExecutionContext(event);
        const signal = owner.signal(task);
        const isCurrent = () =>
          !!signal && !signal.aborted && owner.byServerId(event.taskId) === task && task.info?.id === event.taskId && task.info.running;

        if (signal && isCurrent()) {
          scope.addContextCreators([[taskEventAdmissionContext, () => ({ task, signal, isCurrent })]]);
          await this.onExecuteEvent.execute(event, scope);
        }

        break;
      }
    }
  }

  private getDirectory(session: EffectSession): SessionTaskDirectory {
    if (this.disposed) {
      throw new Error('The async task service is disposed');
    }

    const existing = this.directories.get(session);

    if (existing) {
      if (!existing.active) {
        throw new Error('The async task session is no longer active');
      }

      return existing;
    }

    this.directory?.close();
    const owner = new SessionTaskDirectory(session);
    const lifetime = Atom.make(get => {
      get.addFinalizer(() => {
        owner.close();

        if (this.directory === owner) {
          this.directory = undefined;
        }
      });
    }).pipe(Atom.keepAlive);

    session.registry.get(lifetime);
    this.directories.set(session, owner);
    this.directory = owner;

    return owner;
  }

  async run(task: AsyncTask): Promise<AsyncTaskInfo> {
    const owner = this.taskDirectories.get(task);
    const session = owner?.active && owner.get(task.id) === task ? owner.session : undefined;
    assertActiveTaskSession(session);

    if (task.info === null) {
      await task.run();
    }

    return Effect.runPromise(session.run(Effect.tryPromise({ try: () => task.promise, catch: error => error })));
  }

  async runAndRelease(task: AsyncTask): Promise<AsyncTaskInfo> {
    try {
      return await this.run(task);
    } finally {
      this.releaseSettled(task);
    }
  }

  releaseSettled(task: AsyncTask): void {
    const owner = this.taskDirectories.get(task);

    if (!task.pending && owner?.get(task.id) === task) {
      owner.remove(task);
    }
  }

  async remove(taskId: string): Promise<void> {
    const owner = this.directory;
    const task = owner?.get(taskId);

    if (!owner || !task) {
      return;
    }

    if (task.pending) {
      throw new Error('Cant remove unfinished task');
    }

    const ownedId = task.info && owner.byServerId(task.info.id) === task ? task.info.id : undefined;
    owner.remove(task);

    if (ownedId !== undefined && owner.active) {
      await this.readInSession(owner.session, ownedId, true);
    }
  }

  async cancel(taskId: string): Promise<void> {
    const task = this.directory?.get(taskId);

    await task?.cancelAsync();
  }

  async cancelTask(id: string): Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;
    assertActiveTaskSession(session);

    await this.cancelInSession(session, id);
  }

  async readTask(id: string, removeOnFinish: boolean): Promise<AsyncTaskInfo> {
    const session = this.effects.applicationIfInitialized?.current;
    assertActiveTaskSession(session);

    return await this.readInSession(session, id, removeOnFinish);
  }

  attach(session: EffectSession, taskId: string): AsyncTask {
    assertActiveTaskSession(session);
    const owner = this.getDirectory(session);

    return owner.findAttachment(taskId) ?? this.createInDirectory(() => this.readInSession(session, taskId, false), owner, taskId);
  }

  private cancelInSession(session: EffectSession, id: string): Promise<void> {
    return this.runInSession(
      session,
      Effect.flatMap(AsyncTaskApi, api => api.cancel(id)),
    );
  }

  private async readInSession(session: EffectSession, id: string, removeOnFinish: boolean): Promise<AsyncTaskInfo> {
    const info = await this.runInSession(
      session,
      Effect.flatMap(AsyncTaskApi, api => api.read(id, removeOnFinish)),
    );

    if (info.id !== id) {
      throw new Error('The async task read did not match the requested task');
    }

    return toLegacyAsyncTaskInfo(info);
  }

  private runInSession<A, E>(session: EffectSession, operation: Effect.Effect<A, E, AsyncTaskApi>): Promise<A> {
    return Effect.runPromise(
      session.run(
        Effect.gen(function* runAsyncTaskOperation() {
          const transport = yield* Atom.get(sessionGraphQLTransport);

          if (!transport) {
            return yield* Effect.fail(new Error('The async task session has no GraphQL transport'));
          }

          return yield* operation.pipe(
            Effect.provide(AsyncTaskApi.layer),
            Effect.provide(transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter: () => assertActiveTaskSession(session) }),
          );
        }),
      ),
    );
  }
}

function assertActiveTaskSession(session: EffectSession | undefined): asserts session is EffectSession {
  if (!session?.active) {
    throw new Error('The async task session is no longer active');
  }
}
