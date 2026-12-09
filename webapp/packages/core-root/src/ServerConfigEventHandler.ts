/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, type Scope } from 'effect';

import type { CbConfigEvent as IServerConfigEvent } from '@cloudbeaver/core-sdk';

import type { ServerConfigResource } from './ServerConfigResource.js';
import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, type SessionEventSource, SessionEvents, SessionEventTopic } from './SessionEventSource.js';

export { type IServerConfigEvent };

export class ServerConfigEventHandler extends TopicEventHandler<IServerConfigEvent, ISessionEvent> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbConfig, sessionEventSource);
  }

  map(event: ISessionEvent): IServerConfigEvent {
    return event as IServerConfigEvent;
  }
}

export class ServerConfigurationEvents extends Context.Service<
  ServerConfigurationEvents,
  {
    readonly subscribe: (config: ServerConfigResource, onChange: () => void) => Effect.Effect<void, never, Scope.Scope>;
  }
>()('@cloudbeaver/core-root/ServerConfigurationEvents') {
  static readonly layer = Layer.effect(
    ServerConfigurationEvents,
    Effect.gen(function* makeServerConfigurationEvents() {
      const source = yield* SessionEvents;
      const handler = yield* Effect.acquireRelease(
        Effect.sync(() => new ServerConfigEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );

      return ServerConfigurationEvents.of({
        subscribe: (config, onChange) =>
          Effect.acquireRelease(
            Effect.sync(() => handler.on(onChange, () => undefined, undefined, config)),
            unsubscribe => Effect.sync(unsubscribe),
          ).pipe(Effect.asVoid),
      });
    }),
  );
}
