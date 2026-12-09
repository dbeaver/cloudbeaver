/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { WsAsyncTaskInfo } from '@cloudbeaver/core-sdk';

import { TopicEventHandler } from '../ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, type SessionEventId, type SessionEventSource, SessionEvents, SessionEventTopic } from '../SessionEventSource.js';

export class AsyncTaskInfoEventHandler extends TopicEventHandler<WsAsyncTaskInfo, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbSessionTask, sessionEventSource);
  }

  map(event: ISessionEvent): WsAsyncTaskInfo {
    return event as WsAsyncTaskInfo;
  }
}

export class AsyncTaskEvents extends Context.Service<AsyncTaskEvents, AsyncTaskInfoEventHandler>()('@cloudbeaver/core-root/AsyncTaskEvents') {
  static readonly layer = Layer.effect(
    AsyncTaskEvents,
    Effect.gen(function* makeAsyncTaskEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new AsyncTaskInfoEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
