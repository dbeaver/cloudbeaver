/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Deferred, Effect, Exit, Fiber, Scope } from 'effect';
import { AtomRegistry } from 'effect/reactivity';
import { describe, expect, it } from 'vitest';

import { navigationWritePending, trackNavigationWrite } from './navigationWriteActivity.js';

describe('navigation write activity', () => {
  it('stays pending until overlapping writes settle and does not carry activity into another session', async () => {
    const registry = AtomRegistry.make();
    const nextRegistry = AtomRegistry.make();
    const scope = Scope.makeUnsafe();
    const updates: boolean[] = [];
    const unsubscribe = registry.subscribe(navigationWritePending, pending => updates.push(pending));

    try {
      await Effect.runPromise(
        Effect.gen(function* checkWriteActivity() {
          const started = yield* Deferred.make<void>();
          const finish = yield* Deferred.make<void>();
          const first = yield* Effect.forkIn(
            trackNavigationWrite(Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(finish)))),
            scope,
          );
          yield* Deferred.await(started);

          const secondStarted = yield* Deferred.make<void>();
          const second = yield* Effect.forkIn(
            trackNavigationWrite(Deferred.succeed(secondStarted, undefined).pipe(Effect.andThen(Effect.never))),
            scope,
          );
          yield* Deferred.await(secondStarted);
          expect(registry.get(navigationWritePending)).toBe(true);
          expect(nextRegistry.get(navigationWritePending)).toBe(false);

          yield* Deferred.succeed(finish, undefined);
          yield* Fiber.join(first);
          expect(registry.get(navigationWritePending)).toBe(true);

          const error = yield* Effect.exit(trackNavigationWrite(Effect.fail('write rejected')));
          expect(error).toEqual(Exit.fail('write rejected'));
          expect(registry.get(navigationWritePending)).toBe(true);

          yield* Fiber.interrupt(second);
          expect(registry.get(navigationWritePending)).toBe(false);
          expect(updates).toEqual([true, false]);
        }).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
      );
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void));
      unsubscribe();
      registry.dispose();
      nextRegistry.dispose();
    }
  });
});
