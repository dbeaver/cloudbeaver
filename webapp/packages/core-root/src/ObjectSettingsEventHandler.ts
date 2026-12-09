/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { WsObjectSettingsEvent } from '@cloudbeaver/core-sdk';

import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, type SessionEventId, type SessionEventSource, SessionEvents, SessionEventTopic } from './SessionEventSource.js';

export type IObjectSettingsEvent = WsObjectSettingsEvent;

export class ObjectSettingsEventHandler extends TopicEventHandler<IObjectSettingsEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbObjectSettings, sessionEventSource);
  }

  map(event: ISessionEvent): IObjectSettingsEvent {
    return event as IObjectSettingsEvent;
  }
}

export class ObjectSettingsEvents extends Context.Service<ObjectSettingsEvents, ObjectSettingsEventHandler>()('@cloudbeaver/core-root/ObjectSettingsEvents') {
  static readonly layer = Layer.effect(
    ObjectSettingsEvents,
    Effect.gen(function* makeObjectSettingsEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ObjectSettingsEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
