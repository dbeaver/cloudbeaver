/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, type Context, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AsyncResult } from 'effect/reactivity';

import type { ServerSession } from '../domain/ServerSession.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';

type PermissionFailure = Effect.Error<ReturnType<Context.Service.Shape<typeof ServerSession>['readPermissionsFresh']>>;

interface PermissionCache {
  readonly result: AsyncResult.AsyncResult<readonly string[], PermissionFailure>;
  readonly revision: number;
  readonly settledRevision: number;
  readonly synchronizedRevision: number;
  readonly synchronizationRequest: number | null;
}

const empty: readonly string[] = Object.freeze([]);

export function createSessionPermissionsState(service: Context.Service.Shape<typeof ServerSession>, work: EffectSessionWork) {
  const cache = Atom.make<PermissionCache>({
    result: AsyncResult.initial(),
    revision: 0,
    settledRevision: -1,
    synchronizedRevision: -1,
    synchronizationRequest: null,
  }).pipe(Atom.keepAlive);

  const query = Atom.make(get => get(cache).result);
  const revision = Atom.make(get => get(cache).revision);
  const outdated = Atom.make(get => {
    const current = get(cache);

    return (
      current.synchronizationRequest !== null ||
      current.result._tag !== 'Success' ||
      current.result.waiting ||
      current.revision !== current.synchronizedRevision
    );
  });

  const snapshot = Atom.make(get => {
    const current = get(cache);
    const stale = get(outdated);

    return {
      result: current.result,
      outdated: stale,
      synchronizationRequired: current.synchronizationRequest !== null,
      needsRefresh: current.settledRevision !== current.revision,
      grants: Option.getOrElse(AsyncResult.value(current.result), () => empty),
    };
  });

  const lane = Semaphore.makeUnsafe(1);
  const invalidate = Atom.update(cache, current => ({ ...current, revision: current.revision + 1 }));
  const clear = Atom.update(cache, current => ({
    ...current,
    result: AsyncResult.initial(),
    revision: current.revision + 1,
    settledRevision: -1,
    synchronizedRevision: -1,
  }));

  let completed = 0;
  let synchronization = 0;

  const requestSynchronization = Effect.gen(function* requestPermissionSynchronization() {
    const request = ++synchronization;
    yield* Atom.update(cache, current => ({
      ...current,
      synchronizationRequest: request,
    }));

    return request;
  });

  const approveSynchronization = (request: number) =>
    Atom.modify(cache, current =>
      current.synchronizationRequest === request
        ? [true, { ...current, revision: current.revision + 1, synchronizationRequest: null }]
        : [false, current],
    );

  const declineSynchronization = (request: number) =>
    Atom.modify(cache, current =>
      current.synchronizationRequest === request ? [true, { ...current, synchronizationRequest: null }] : [false, current],
    );

  const refreshSnapshot = work(
    Effect.suspend(() => {
      const requested = completed;

      return lane.withPermit(
        Effect.gen(function* refreshSessionPermissions() {
          const current = yield* Atom.get(cache);

          if (requested !== completed && current.settledRevision === current.revision) {
            if (current.result._tag === 'Success' && !current.result.waiting) {
              return current.result.value;
            }

            if (current.result._tag === 'Failure' && !current.result.waiting) {
              return yield* Effect.failCause(current.result.cause);
            }
          }

          return yield* Effect.gen(function* synchronizeSessionPermissions() {
            while (true) {
              const current = yield* Atom.modify(cache, current => [current, { ...current, result: AsyncResult.waiting(current.result) }]);

              const result = yield* Effect.exit(
                Effect.map(service.readPermissionsFresh(), values => Object.freeze([...new Set(values.filter(value => value !== null))])),
              );

              if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
                return yield* Effect.failCause(result.cause);
              }

              const published = yield* Atom.modify(cache, latest =>
                latest.revision !== current.revision
                  ? [false, latest]
                  : [
                      true,
                      {
                        ...latest,
                        result: AsyncResult.fromExitWithPrevious(result, Option.some(latest.result)),
                        settledRevision: current.revision,
                        synchronizedRevision: Exit.isSuccess(result) ? current.revision : latest.synchronizedRevision,
                      },
                    ],
              );

              if (!published) {
                continue;
              }

              completed++;

              if (Exit.isFailure(result)) {
                return yield* Effect.failCause(result.cause);
              }

              return result.value;
            }
          }).pipe(
            Effect.onInterrupt(() =>
              Atom.update(cache, current => ({
                ...current,
                result: current.result.waiting
                  ? AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(current.result) })
                  : current.result,
              })),
            ),
          );
        }),
      );
    }),
  );

  const readSnapshot = work(
    Effect.gen(function* readSessionPermissions() {
      const current = yield* Atom.get(cache);

      if (!current.result.waiting && current.settledRevision === current.revision) {
        if (current.result._tag === 'Success') {
          return current.result.value;
        }

        if (current.result._tag === 'Failure') {
          return yield* Effect.failCause(current.result.cause);
        }
      }

      return yield* refreshSnapshot;
    }),
  );

  return {
    query,
    revision,
    outdated,
    snapshot,
    invalidate,
    clear,
    requestSynchronization,
    approveSynchronization,
    declineSynchronization,
    readSnapshot,
    refreshSnapshot,
  };
}

export type SessionPermissionsState = ReturnType<typeof createSessionPermissionsState>;
