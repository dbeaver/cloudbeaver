/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { CbServerEvent } from '@cloudbeaver/core-sdk';

import { type SessionEventSource, SessionEvents, SessionEventTopic, type ISessionEvent } from './SessionEventSource.js';
import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';

export class WorkspaceConfigEventHandler extends TopicEventHandler<CbServerEvent, ISessionEvent> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbWorkspaceConfiguration, sessionEventSource);
  }

  map(event: ISessionEvent): CbServerEvent {
    return event as CbServerEvent;
  }
}

export class WorkspaceConfigurationEvents extends Context.Service<WorkspaceConfigurationEvents, WorkspaceConfigEventHandler>()(
  '@cloudbeaver/core-root/WorkspaceConfigurationEvents',
) {
  static readonly layer = Layer.effect(
    WorkspaceConfigurationEvents,
    Effect.gen(function* makeWorkspaceConfigurationEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new WorkspaceConfigEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
