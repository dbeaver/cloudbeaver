/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import type { WsSessionExpiredEvent } from '@cloudbeaver/core-sdk';

import { ServerEventId, type SessionEventSource, SessionEvents } from './SessionEventSource.js';
import { SessionExpiration, type SessionExpireService } from './SessionExpireService.js';

export class SessionExpireEventService {
  static readonly acquire = Effect.gen(function* acquireSessionExpirationEvents() {
    const events = yield* SessionEvents;
    const expiration = yield* SessionExpiration;
    const scope = yield* Effect.scope;

    // The existing dependency registration decides when to activate the listener.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.sync(() => new SessionExpireEventService(events, expiration)),
        service => Effect.sync(service.unsubscribe),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  private readonly unsubscribe: () => void;

  constructor(
    sessionEventSource: SessionEventSource,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    this.unsubscribe = sessionEventSource.onEvent<WsSessionExpiredEvent>(ServerEventId.CbSessionExpired, () => {
      this.onSessionExpireEvent();
    });
  }

  private onSessionExpireEvent(): void {
    this.sessionExpireService.sessionExpired();
  }
}

export class SessionExpirationEvents extends Context.Service<SessionExpirationEvents, Effect.Effect<SessionExpireEventService>>()(
  '@cloudbeaver/core-root/SessionExpirationEvents',
) {
  static readonly layer = Layer.effect(SessionExpirationEvents, SessionExpireEventService.acquire);
}
