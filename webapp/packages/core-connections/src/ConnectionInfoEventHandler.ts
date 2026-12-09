/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { type ISessionEvent, type SessionEventId, type SessionEventSource, SessionEvents, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { CbDatasourceEvent as IConnectionInfoEvent } from '@cloudbeaver/core-sdk';

export type { IConnectionInfoEvent };

export class ConnectionInfoEventHandler extends TopicEventHandler<IConnectionInfoEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbDatasource, sessionEventSource);
  }

  map(event: ISessionEvent): IConnectionInfoEvent {
    return event as IConnectionInfoEvent;
  }
}

export class ConnectionInfoEvents extends Context.Service<ConnectionInfoEvents, ConnectionInfoEventHandler>()('@cloudbeaver/core-connections/ConnectionInfoEvents') {
  static readonly layer = Layer.effect(
    ConnectionInfoEvents,
    Effect.gen(function* makeConnectionInfoEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ConnectionInfoEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
