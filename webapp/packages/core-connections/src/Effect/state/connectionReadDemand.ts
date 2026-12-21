/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect, RcRef, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

const events = Atom.make<RcRef.RcRef<void> | null>(null).pipe(Atom.keepAlive);
const retained = Atom.make(false).pipe(Atom.keepAlive);

export function bindConnectionEvents(application: EffectRuntimeService['Service'], topics: readonly { acquireDemand(): () => void }[]): () => void {
  return application.registry.subscribe(
    application.session,
    result => {
      if (result._tag !== 'Success' || !result.value.active) {
        return;
      }

      const session = result.value;
      const { registry } = session;
      session.registerIngress(
        Effect.gen(function* bindSessionConnectionEvents() {
          const ref = yield* RcRef.make({
            acquire: Effect.gen(function* retainConnectionTopics() {
              for (const topic of topics) {
                if (!session.active) {
                  return yield* Effect.interrupt;
                }

                yield* Effect.acquireRelease(
                  Effect.sync(() => topic.acquireDemand()),
                  release => Effect.sync(release),
                );
              }

              yield* Effect.acquireRelease(
                Effect.sync(() => registry.set(retained, true)),
                () => Effect.sync(() => registry.set(retained, false)),
              );
            }),
          });

          yield* Effect.acquireRelease(Atom.set(events, ref), () => Atom.set(events, null));
        }),
      );
    },
    { immediate: true },
  );
}

export function connectionEventsRetained(session: EffectSession): boolean {
  return session.active && session.registry.get(retained);
}

export function retainConnectionEvents(session: EffectSession): Effect.Effect<void, never, Scope.Scope> {
  return Effect.suspend(() => {
    const ref = session.active && session.registry.get(events);
    return ref ? RcRef.get(ref) : Effect.interrupt;
  });
}
