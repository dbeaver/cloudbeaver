/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { type ISessionEvent, type SessionEventSource, SessionEvents, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { CbDatabaseOutputLogEvent, CbSessionLogEvent as ISessionLogEvent } from '@cloudbeaver/core-sdk';

export { type ISessionLogEvent };

export class OutputLogsEventHandler extends TopicEventHandler<ISessionLogEvent, ISessionEvent> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbDatabaseOutputLog, sessionEventSource);
  }

  map(event: CbDatabaseOutputLogEvent) {
    return event;
  }
}

export class SqlOutputLogEvents extends Context.Service<SqlOutputLogEvents, Effect.Effect<OutputLogsEventHandler>>()(
  '@cloudbeaver/plugin-sql-editor/SqlOutputLogEvents',
) {
  static readonly layer = Layer.effect(
    SqlOutputLogEvents,
    Effect.gen(function* makeSqlOutputLogEvents() {
      const source = yield* SessionEvents;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new OutputLogsEventHandler(source)),
          handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}
