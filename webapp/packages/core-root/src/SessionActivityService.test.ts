/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Exit, Layer, Scope } from 'effect';
import { TestClock } from 'effect/testing';
import { expect, test, vi } from 'vitest';

import { ClientActivity } from '@cloudbeaver/core-client-activity';

import { SESSION_TOUCH_TIME_PERIOD, SessionActivityPing, SessionActivityService } from './SessionActivityService.js';

test('pings only on activity, throttles repeated pings, and unsubscribes with its scope', () => {
  const ping = vi.fn();
  const pingLayer = Layer.succeed(SessionActivityPing, { ping: Effect.sync(ping) });
  const sessionLayer = SessionActivityService.layer.pipe(Layer.provide(pingLayer));

  return Effect.runPromise(
    Effect.gen(function* checkSessionActivity() {
      const activity = yield* ClientActivity;
      const parentScope = yield* Effect.scope;
      const sessionScope = yield* Scope.fork(parentScope);
      yield* Layer.buildWithScope(sessionLayer, sessionScope);

      yield* activity.resetActivity();
      expect(ping).not.toHaveBeenCalled();

      yield* activity.updateActivity();
      yield* TestClock.adjust(SESSION_TOUCH_TIME_PERIOD - 1);
      yield* activity.updateActivity();
      expect(ping).toHaveBeenCalledTimes(1);

      yield* TestClock.adjust(1);
      yield* activity.updateActivity();
      expect(ping).toHaveBeenCalledTimes(2);

      yield* Scope.close(sessionScope, Exit.void);
      yield* TestClock.adjust(SESSION_TOUCH_TIME_PERIOD);
      yield* activity.updateActivity();
      expect(ping).toHaveBeenCalledTimes(2);
    }).pipe(Effect.scoped, Effect.provide(ClientActivity.layer), Effect.provide(TestClock.layer())),
  );
});
