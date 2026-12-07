/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Fiber, type Scope } from 'effect';

export type EffectSessionWork = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;

export function createScopedWork(scope: Scope.Scope, isActive: () => boolean): EffectSessionWork {
  return effect =>
    Effect.uninterruptibleMask(restore =>
      Effect.suspend(() =>
        isActive()
          ? Effect.flatMap(Effect.forkIn(restore(Effect.suspend(() => (isActive() ? effect : Effect.interrupt))), scope), fiber =>
              Effect.matchCauseEffect(restore(Fiber.join(fiber)), {
                onFailure: cause => Effect.failCause(cause),
                onSuccess: value => (isActive() ? Effect.succeed(value) : Effect.interrupt),
              }).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber))),
            )
          : Effect.interrupt,
      ),
    );
}
