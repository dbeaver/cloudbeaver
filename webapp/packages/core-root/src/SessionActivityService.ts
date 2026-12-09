/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Clock, Context, Duration, Effect, Layer, Ref } from 'effect';

import { ClientActivity } from '@cloudbeaver/core-client-activity';

export const SESSION_TOUCH_TIME_PERIOD = 1000 * 60;

export class SessionActivityPing extends Context.Service<SessionActivityPing, { readonly ping: Effect.Effect<void> }>()(
  '@cloudbeaver/core-root/SessionActivityPing',
) {}

export class SessionActivityService extends Context.Service<SessionActivityService, { readonly touch: Effect.Effect<void> }>()(
  '@cloudbeaver/core-root/SessionActivityService',
) {
  static readonly layer = Layer.effect(
    SessionActivityService,
    Effect.gen(function* makeSessionActivity() {
      const activity = yield* ClientActivity;
      const session = yield* SessionActivityPing;
      const nextPingAt = yield* Ref.make(0n);
      const interval = Duration.toNanosUnsafe(SESSION_TOUCH_TIME_PERIOD);

      const touch = Effect.gen(function* touchSession() {
        const now = yield* Clock.currentTimeNanos;
        const shouldPing = yield* Ref.modify(nextPingAt, deadline => (now < deadline ? [false, deadline] : [true, now + interval]));

        if (shouldPing) {
          yield* session.ping;
        }
      });

      yield* activity.subscribe(active => (active ? touch : Effect.void));

      return SessionActivityService.of({ touch });
    }),
  );
}
