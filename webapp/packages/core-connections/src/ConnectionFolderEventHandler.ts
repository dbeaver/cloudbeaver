/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { type ISessionEvent, type SessionEventId, type SessionEventSource, SessionEvents, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { CbDatasourceFolderEvent as IConnectionFolderEvent } from '@cloudbeaver/core-sdk';

export type { IConnectionFolderEvent };

export class ConnectionFolderEventHandler extends TopicEventHandler<IConnectionFolderEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbDatasourceFolder, sessionEventSource);
  }

  map(event: any): IConnectionFolderEvent {
    return event;
  }
}

export class ConnectionFolderEvents extends Context.Service<ConnectionFolderEvents, Effect.Effect<ConnectionFolderEventHandler>>()(
  '@cloudbeaver/core-connections/ConnectionFolderEvents',
) {
  static readonly layer = Layer.effect(
    ConnectionFolderEvents,
    Effect.gen(function* makeConnectionFolderEvents() {
      const source = yield* SessionEvents;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ConnectionFolderEventHandler(source)),
          handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}
