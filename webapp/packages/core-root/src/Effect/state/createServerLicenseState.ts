/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, type Context, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AsyncResult } from 'effect/reactivity';

import type { ServerConfigurationState } from '../../ServerConfiguration/state/createServerConfigurationState.js';
import type { ServerLicense } from '../domain/ServerLicense.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';

type LicenseValue = Effect.Success<ReturnType<Context.Service.Shape<typeof ServerLicense>['readFresh']>>;
type LicenseFailure =
  Effect.Error<ReturnType<Context.Service.Shape<typeof ServerLicense>['readFresh']>> | Effect.Error<ServerConfigurationState['readSnapshot']>;

interface LicenseCache {
  readonly result: AsyncResult.AsyncResult<LicenseValue, LicenseFailure>;
  readonly epoch: number;
  readonly revision: number;
  readonly settledRevision: number;
  readonly synchronizedRevision: number;
}

export function createServerLicenseState(
  service: Context.Service.Shape<typeof ServerLicense>,
  configuration: ServerConfigurationState,
  work: EffectSessionWork,
) {
  const cache = Atom.make<LicenseCache>({
    result: AsyncResult.initial(),
    epoch: 0,
    revision: 0,
    settledRevision: -1,
    synchronizedRevision: -1,
  }).pipe(Atom.keepAlive);

  const query = Atom.make(get => get(cache).result);
  const snapshot = Atom.make(get => {
    const current = get(cache);

    return {
      ...current,
      value: Option.getOrNull(AsyncResult.value(current.result)),
      needsRefresh: current.settledRevision !== current.revision,
      outdated: current.result._tag !== 'Success' || current.result.waiting || current.synchronizedRevision !== current.revision,
    };
  });

  const lane = Semaphore.makeUnsafe(1);
  let active = true;
  let completed = 0;
  const invalidate = Atom.update(cache, current => ({ ...current, revision: current.revision + 1 }));
  const clear = Atom.update(cache, current => ({
    result: AsyncResult.initial(),
    epoch: current.epoch + 1,
    revision: current.revision + 1,
    settledRevision: -1,
    synchronizedRevision: -1,
  }));

  const read = (refresh: boolean) =>
    work(
      Effect.gen(function* readServerLicense() {
        const initial = yield* Atom.get(cache);
        const requested = completed;
        const epoch = initial.epoch;

        return yield* lane.withPermit(
          Effect.gen(function* synchronizeServerLicense() {
            while (true) {
              let current = yield* Atom.get(cache);

              if (!active || current.epoch !== epoch) {
                return yield* Effect.interrupt;
              }

              if ((!refresh || requested !== completed) && current.settledRevision === current.revision && !current.result.waiting) {
                if (current.result._tag === 'Success') {
                  return { value: current.result.value, revision: current.revision };
                }

                if (current.result._tag === 'Failure') {
                  return yield* Effect.failCause(current.result.cause);
                }
              }

              if (refresh && current.settledRevision === current.revision) {
                yield* invalidate;
                current = yield* Atom.get(cache);
              }

              const pending = yield* Atom.modify(cache, latest =>
                active && latest.epoch === epoch ? [latest, { ...latest, result: AsyncResult.waiting(latest.result) }] : [null, latest],
              );

              if (!pending) {
                return yield* Effect.interrupt;
              }

              current = pending;

              const result = yield* Effect.exit(
                Effect.gen(function* loadServerLicense() {
                  yield* configuration.readSnapshot;
                  const latest = yield* Atom.get(cache);

                  if (!active || latest.epoch !== epoch) {
                    return yield* Effect.interrupt;
                  }

                  return Object.freeze({ ...(yield* service.readFresh()) });
                }),
              );

              if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
                return yield* Effect.failCause(result.cause);
              }

              const published = yield* Atom.modify(cache, latest => {
                if (!active || latest.epoch !== epoch || latest.revision !== current.revision) {
                  return [false, latest];
                }

                completed++;

                return [
                  true,
                  {
                    ...latest,
                    result: AsyncResult.fromExitWithPrevious(result, Option.some(latest.result)),
                    settledRevision: current.revision,
                    synchronizedRevision: Exit.isSuccess(result) ? current.revision : latest.synchronizedRevision,
                  },
                ];
              });

              const latest = yield* Atom.get(cache);

              if (!active || latest.epoch !== epoch) {
                return yield* Effect.interrupt;
              }

              if (!published || latest.revision !== current.revision) {
                continue;
              }

              if (Exit.isFailure(result)) {
                return yield* Effect.failCause(result.cause);
              }

              return { value: result.value, revision: current.revision };
            }
          }).pipe(
            Effect.onInterrupt(() =>
              Atom.update(cache, latest =>
                active && latest.epoch === epoch && latest.result.waiting
                  ? {
                      ...latest,
                      result: AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(latest.result) }),
                      settledRevision: -1,
                    }
                  : latest,
              ),
            ),
          ),
        );
      }),
    );

  return {
    query,
    snapshot,
    invalidate,
    clear,
    readSnapshot: read(false),
    refreshSnapshot: read(true),
    dispose: Effect.andThen(
      Effect.sync(() => {
        active = false;
      }),
      clear,
    ),
  };
}

export type ServerLicenseState = ReturnType<typeof createServerLicenseState>;
