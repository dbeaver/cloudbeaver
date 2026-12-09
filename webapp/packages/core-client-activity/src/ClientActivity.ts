/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, FiberHandle, Layer, Ref, type Scope } from 'effect';

export const INACTIVE_PERIOD_TIME = 1000 * 60;

type ActivityListener = (active: boolean) => Effect.Effect<void>;

export class ClientActivity extends Context.Service<
  ClientActivity,
  {
    readonly isActive: Effect.Effect<boolean>;
    readonly updateActivity: () => Effect.Effect<void>;
    readonly resetActivity: () => Effect.Effect<void>;
    readonly subscribe: (listener: ActivityListener) => Effect.Effect<void, never, Scope.Scope>;
  }
>()('@cloudbeaver/core-client-activity/ClientActivity') {
  static readonly layer = Layer.effect(
    ClientActivity,
    Effect.gen(function* makeClientActivity() {
      const active = yield* Ref.make(false);
      const countdown = yield* FiberHandle.make<void, never>();
      const listeners = new Set<ActivityListener>();

      const notify = (value: boolean) => Effect.forEach(listeners, listener => listener(value), { discard: true });

      const expire = Ref.set(active, false).pipe(Effect.andThen(notify(false)));

      const updateActivity = Effect.fnUntraced(function* updateActivity() {
        yield* Ref.set(active, true);
        yield* FiberHandle.run(countdown, Effect.sleep(INACTIVE_PERIOD_TIME).pipe(Effect.andThen(expire)));
        yield* notify(true);
      });

      const resetActivity = Effect.fnUntraced(function* resetActivity() {
        yield* FiberHandle.clear(countdown);
        yield* expire;
      });

      return ClientActivity.of({
        isActive: Ref.get(active),
        updateActivity,
        resetActivity,
        subscribe: listener =>
          Effect.acquireRelease(
            Effect.sync(() => {
              listeners.add(listener);
            }),
            () =>
              Effect.sync(() => {
                listeners.delete(listener);
              }),
          ),
      });
    }),
  );
}
