/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import type { ITask, TaskScheduler } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService, toLegacyAsyncTaskInfo } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type AsyncTaskInfo, SessionError, type TransactionLogInfoItem } from '@cloudbeaver/core-sdk';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { getAsyncTaskInfo } from '@cloudbeaver/core-sdk/effect/root';
import { Effect } from 'effect';

import type { ConnectionExecutionContexts } from './ConnectionExecutionContexts.js';
import type { IConnectionExecutionContextInfo } from './ExecutionContextInfo.js';
import { type ContextClient, executionContextRequest, runExecutionContextRequest } from './executionContextTransport.js';
import type { IConnectionExecutionContext } from './IConnectionExecutionContext.js';

export interface IConnectionExecutionContextUpdateTaskInfo {
  name?: string;
  result?: string | boolean;
}

export interface ITransactionLogRead {
  readonly session: EffectSession;
  readonly projectId: string;
  readonly connectionId: string;
  readonly isCurrent: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly read: (admitted: () => boolean) => Effect.Effect<TransactionLogInfoItem[], unknown>;
}

export class ConnectionExecutionContext implements IConnectionExecutionContext {
  get context(): IConnectionExecutionContextInfo | undefined {
    return this.connectionExecutionContexts.identity(this.contextId, this.session) === this.identity
      ? this.connectionExecutionContexts.get(this.contextId, this.session)
      : undefined;
  }

  get executing(): boolean {
    return this.session.active && this.scheduler.isExecuting(this.identity);
  }

  get cancellable(): boolean {
    return this.session.active && (this.currentTask?.cancellable || false);
  }

  get autoCommit(): boolean | undefined {
    if (!this.context) {
      return;
    }

    return this.context.autoCommit;
  }

  private currentTask: ITask<any> | null;

  constructor(
    private readonly contextId: string,
    private readonly identity: object,
    private readonly session: EffectSession,
    private readonly scheduler: TaskScheduler<object>,
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
  ) {
    this.currentTask = null;
    makeObservable<this, 'currentTask'>(this, {
      currentTask: observable.ref,
    });
  }

  subscribeContext(listener: () => void): () => void {
    return this.connectionExecutionContexts.subscribeContext(this.contextId, this.session, this.identity, listener);
  }

  subscribeExecuting(listener: () => void): () => void {
    if (!this.session.active || !this.context) {
      return () => {};
    }

    return this.scheduler.subscribeExecuting(this.identity, () => {
      if (this.session.active && this.context) {
        listener();
      }
    });
  }

  matchesContextIdentity(session: EffectSession, identity: object): boolean {
    return this.session === session && this.identity === identity && this.context !== undefined;
  }

  run<T>(task: () => Promise<T>, cancel?: () => Promise<any> | void, end?: () => Promise<any> | void): ITask<T> {
    if (!this.context) {
      throw new Error('Execution Context not found');
    }

    const scheduled = this.scheduler
      .schedule(
        this.identity,
        () => {
          if (!this.context) {
            return Promise.reject(new Error('The queued execution context is no longer admitted'));
          }

          return task();
        },
        { cancel },
      )
      .finally(end)
      .finally(() => {
        if (this.currentTask === scheduled) {
          this.currentTask = null;
        }
      });

    this.currentTask = scheduled;

    return scheduled;
  }

  async cancel(): Promise<void> {
    await this.scheduler.cancel(this.identity);
  }

  async closeResult(resultId: string, isCurrent: () => boolean): Promise<void> {
    if (!this.context) {
      return;
    }

    const key = this.captureKey();
    const enter = () => {
      key.enter();

      if (!isCurrent()) {
        throw new Error('The result close is no longer admitted');
      }
    };

    await this.scheduler.schedule(this.identity, async () => {
      if (!this.context || !isCurrent()) {
        return;
      }

      try {
        await runExecutionContextRequest(this.session, enter, api => api.closeResult({ ...key.variables, resultId }), 'write');
      } catch (error) {
        if (this.context && isCurrent()) {
          throw error;
        }
      }
    });
  }

  async destroy(): Promise<void> {
    if (!this.context) {
      return;
    }

    await this.cancel();
    await this.connectionExecutionContexts.destroy(this.contextId, this.session, this.identity);
  }

  async update(defaultCatalog?: string, defaultSchema?: string): Promise<IConnectionExecutionContextInfo> {
    if (!this.context) {
      throw new Error('Execution Context not found');
    }

    return await this.connectionExecutionContexts.update(this.contextId, defaultCatalog, defaultSchema, this.session, this.identity);
  }

  setAutoCommit(autoCommit: boolean): Promise<IConnectionExecutionContextUpdateTaskInfo> {
    return this.submitTransaction((api, key) => api.asyncSqlSetAutoCommit({ ...key, autoCommit }));
  }

  commit(): Promise<IConnectionExecutionContextUpdateTaskInfo> {
    return this.submitTransaction((api, key) => api.asyncSqlCommitTransaction(key));
  }

  rollback(): Promise<IConnectionExecutionContextUpdateTaskInfo> {
    return this.submitTransaction((api, key) => api.asyncSqlRollbackTransaction(key));
  }

  async getLog(): Promise<TransactionLogInfoItem[]> {
    const binding = this.captureTransactionLogRead();

    if (!binding) {
      throw new Error('The transaction log read is no longer admitted');
    }

    const rows = await Effect.runPromise(binding.read(binding.isCurrent));

    if (!binding.isCurrent()) {
      throw new Error('The transaction log read is no longer admitted');
    }

    return rows;
  }

  captureTransactionLogRead(session = this.session): ITransactionLogRead | undefined {
    const context = this.context;

    if (!session.active || session !== this.session || !context) {
      return undefined;
    }

    const { registry } = session;
    const transport = registry.get(sessionGraphQLTransport);

    if (!transport || transport.client.blockReason instanceof SessionError) {
      return undefined;
    }

    const { projectId, connectionId, id: contextId } = context;
    const isCurrent = () =>
      session.active &&
      this.matchesContextIdentity(session, this.identity) &&
      registry.get(sessionGraphQLTransport) === transport &&
      !(transport.client.blockReason instanceof SessionError);

    return {
      session,
      projectId,
      connectionId,
      isCurrent,
      subscribe: listener => {
        const stopContext = this.subscribeContext(listener);
        const stopTransport = registry.subscribe(sessionGraphQLTransport, listener);

        return () => {
          stopContext();
          stopTransport();
        };
      },
      read: admitted => {
        const enter = () => {
          if (!isCurrent() || !admitted()) {
            throw new Error('The transaction log read is no longer admitted');
          }
        };

        return session.run(
          Effect.sync(enter).pipe(
            Effect.andThen(executionContextRequest(transport, enter, api => api.getTransactionLog({ projectId, connectionId, contextId }))),
            Effect.map(({ log }) => {
              enter();

              return log.transactionLogInfos.map(item => ({ ...item }));
            }),
          ),
        );
      },
    };
  }

  private async submitTransaction<E>(
    submit: (
      api: ContextClient,
      variables: ReturnType<ConnectionExecutionContext['captureKey']>['variables'],
    ) => Effect.Effect<{ readonly taskInfo: getAsyncTaskInfo.Result['taskInfo'] }, E>,
  ): Promise<IConnectionExecutionContextUpdateTaskInfo> {
    const key = this.captureKey();
    const task = this.asyncTaskInfoService.create(async () => {
      const { taskInfo } = await runExecutionContextRequest(this.session, key.enter, api => submit(api, key.variables), 'write');
      return toLegacyAsyncTaskInfo(taskInfo);
    }, this.session);

    const result = await this.run(
      () => this.asyncTaskInfoService.run(task),
      () => this.asyncTaskInfoService.cancel(task.id),
      () => this.asyncTaskInfoService.remove(task.id),
    );

    return mapAsyncTaskInfo(result);
  }

  private captureKey() {
    const context = this.context;

    if (!context) {
      throw new Error('Execution context not found');
    }

    return {
      variables: { projectId: context.projectId, connectionId: context.connectionId, contextId: context.id },
      enter: () => {
        if (!this.context) {
          throw new Error('The execution context is no longer admitted');
        }
      },
    };
  }
}

function mapAsyncTaskInfo(info: AsyncTaskInfo): IConnectionExecutionContextUpdateTaskInfo {
  return {
    name: info.name,
    result: info.taskResult,
  };
}
