/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { type ISessionEvent, type SessionEventId, SessionEvents, type SessionEventSource, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { WsNavigatorMetadataChangedEvent } from '@cloudbeaver/core-sdk';

export class NavMetadataEventHandler extends TopicEventHandler<WsNavigatorMetadataChangedEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbNavigatorMetadata, sessionEventSource);
  }

  protected map(event: WsNavigatorMetadataChangedEvent): WsNavigatorMetadataChangedEvent {
    return event;
  }
}

export class NavMetadataEvents extends Context.Service<NavMetadataEvents, NavMetadataEventHandler>()('@cloudbeaver/core-navigation-tree/NavMetadataEvents') {
  static readonly layer = Layer.effect(
    NavMetadataEvents,
    Effect.gen(function* makeNavMetadataEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new NavMetadataEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
