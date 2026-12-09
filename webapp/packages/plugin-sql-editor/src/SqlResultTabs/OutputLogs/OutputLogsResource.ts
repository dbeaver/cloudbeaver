/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { type ConnectionExecutionContextResource, ExecutionContextCache } from '@cloudbeaver/core-connections';
import { CachedDataResource, type ResourceKeySimple } from '@cloudbeaver/core-resource';
import { ServerEventId } from '@cloudbeaver/core-root';
import type { CbDatabaseOutputLogEvent, WsOutputLogInfo } from '@cloudbeaver/core-sdk';

import type { IOutputLogType } from './IOutputLogTypes.js';
import { type OutputLogsEventHandler, SqlOutputLogEvents } from './OutputLogsEventHandler.js';

export interface IOutputLog extends WsOutputLogInfo {
  severity?: IOutputLogType;
  contextId: string;
  timestamp: number;
}

export class OutputLogsResource extends CachedDataResource<IOutputLog[]> {
  static readonly acquire = Effect.gen(function* acquireOutputLogs() {
    const events = yield* SqlOutputLogEvents;
    const cache = yield* ExecutionContextCache;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeOutputLogsResource() {
          const handler = yield* events;
          const contexts = yield* cache.resource;

          return new OutputLogsResource(handler, contexts);
        }),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly unsubscribe: () => void;
  private readonly onContextDeleted = (key: ResourceKeySimple<string>) => {
    this.setData(this.data.filter(log => log.contextId !== key));
  };
  private useId: string;

  constructor(
    sqlOutputLogsEventHandler: OutputLogsEventHandler,
    private readonly connectionExecutionContextResource: ConnectionExecutionContextResource,
  ) {
    super(() => []);

    this.unsubscribe = sqlOutputLogsEventHandler.onEvent(
      ServerEventId.CbDatabaseOutputLogUpdated,
      (event: CbDatabaseOutputLogEvent) => {
        this.collectMessagesFromEvent(event);
      },
      undefined,
      this,
    );

    // hack, we need to call this.use() to initialize resource at startup
    this.useId = this.useTracker.use(undefined);

    this.connectionExecutionContextResource.onItemDelete.addHandler(this.onContextDeleted);
  }

  private releaseListeners(): void {
    this.connectionExecutionContextResource.onItemDelete.removeHandler(this.onContextDeleted);
    this.unsubscribe();
    this.useTracker.free(undefined, this.useId);
  }

  private collectMessagesFromEvent(event: CbDatabaseOutputLogEvent) {
    const newLogs = event.messages.map(message => ({
      message: message.message,
      severity: message.severity,
      contextId: event.contextId,
      timestamp: event.eventTimestamp,
    })) as IOutputLog[];

    const updatedData: IOutputLog[] = (this.data || []).concat(newLogs);

    this.setData(updatedData);
  }

  override clear(): void {
    super.clear();
    this.useId = this.useTracker.use(undefined);
  }

  deleteLogsByContextId(contextId: string): void {
    this.setData(this.data.filter(log => log.contextId !== contextId));
  }

  protected loader(): IOutputLog[] {
    return this.data;
  }
}

export class SqlOutputLogs extends Context.Service<SqlOutputLogs, { readonly resource: Effect.Effect<OutputLogsResource> }>()(
  '@cloudbeaver/plugin-sql-editor/SqlOutputLogs',
) {
  static readonly layer = Layer.effect(SqlOutputLogs, Effect.map(OutputLogsResource.acquire, resource => SqlOutputLogs.of({ resource })));
}
