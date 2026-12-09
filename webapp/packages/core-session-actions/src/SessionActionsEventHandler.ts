/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import {
  ClientEventId,
  type ISessionEvent,
  type SessionEventId,
  type SessionEventSource,
  SessionEvents,
  SessionEventTopic,
  TopicEventHandler,
} from '@cloudbeaver/core-root';
import { CbEventTopic, type CbActionCancelledEvent, type WsOpenUrlEvent } from '@cloudbeaver/core-sdk';

export class SessionActionsEventHandler extends TopicEventHandler<WsOpenUrlEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(CbEventTopic.CbSessionAction, sessionEventSource);
  }

  cancelAuth(actionId: string): void {
    this.emit<CbActionCancelledEvent>({
      id: ClientEventId.CbClientCancelAction,
      topicId: SessionEventTopic.CbSessionAction,
      actionId,
    });
  }

  map(event: WsOpenUrlEvent): WsOpenUrlEvent {
    return event;
  }
}

export class SessionUrlActionEvents extends Context.Service<SessionUrlActionEvents, Effect.Effect<SessionActionsEventHandler>>()(
  '@cloudbeaver/core-session-actions/SessionUrlActionEvents',
) {
  static readonly layer = Layer.effect(
    SessionUrlActionEvents,
    Effect.gen(function* makeSessionUrlActionEvents() {
      const source = yield* SessionEvents;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new SessionActionsEventHandler(source)),
          handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}
