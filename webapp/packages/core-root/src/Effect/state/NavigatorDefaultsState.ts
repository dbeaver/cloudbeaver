/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Cause, type Context, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AsyncResult } from 'effect/reactivity';

import type { ServerConfigurationState } from '../../ServerConfiguration/state/createServerConfigurationState.js';
import type { ServerNavigatorDefaults } from '../domain/ServerNavigatorDefaults.js';
import { NavigatorDefaultsWriteRejected } from '../domain/errors/NavigatorDefaultsWriteRejected.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import {
  NavigatorDefaultsWriteAttempt,
  type NavigatorDefaultsFailure,
  type NavigatorDefaultsInput,
  type NavigatorDefaultsValue,
} from './NavigatorDefaultsWriteAttempt.js';

interface NavigatorDefaultsCache {
  readonly result: AsyncResult.AsyncResult<NavigatorDefaultsValue, NavigatorDefaultsFailure>;
  readonly writing: boolean;
  readonly epoch: number;
  readonly revision: number;
  readonly acceptedRevision: number;
  readonly settledRevision: number;
}

export class NavigatorDefaultsState {
  private readonly cache = Atom.make<NavigatorDefaultsCache>({
    result: AsyncResult.initial(),
    writing: false,
    epoch: 0,
    revision: 0,
    acceptedRevision: 0,
    settledRevision: -1,
  }).pipe(Atom.keepAlive);
  private readonly lane = Semaphore.makeUnsafe(1);
  private active = true;
  private completed = 0;
  private configurationRevision = -1;
  private configurationValue: unknown;
  private configurationOutdated = false;
  readonly query = Atom.make(get => get(this.cache).result);
  readonly snapshot = Atom.make(get => {
    const current = get(this.cache);
    return { ...current, value: Option.getOrNull(AsyncResult.value(current.result)), needsRefresh: current.settledRevision !== current.revision };
  });

  constructor(
    private readonly service: Context.Service.Shape<typeof ServerNavigatorDefaults>,
    private readonly configuration: ServerConfigurationState,
    private readonly work: EffectSessionWork,
  ) {}

  get invalidate() {
    return Atom.update(this.cache, current => (this.active ? { ...current, revision: current.revision + 1 } : current));
  }

  get clear() {
    return Atom.update(this.cache, current => ({
      result: AsyncResult.initial(),
      writing: false,
      epoch: current.epoch + 1,
      revision: current.revision + 1,
      acceptedRevision: current.acceptedRevision + 1,
      settledRevision: -1,
    }));
  }

  configurationChanged(outdated?: boolean) {
    return Effect.gen({ self: this }, function* invalidateFromConfiguration() {
      const revision = yield* Atom.get(this.configuration.revision);
      const result = yield* Atom.get(this.configuration.query);
      const value = Option.getOrNull(AsyncResult.value(result));
      const changed = revision !== this.configurationRevision || value !== this.configurationValue;
      const newlyOutdated = outdated === true && !this.configurationOutdated;
      this.configurationOutdated = outdated ?? (revision !== this.configurationRevision || result.waiting);
      this.configurationRevision = revision;
      this.configurationValue = value;

      if (changed || newlyOutdated) {
        yield* this.invalidate;
      }
    });
  }

  read(refresh = false, expectedEpoch?: number, isCurrent?: () => boolean) {
    return Effect.gen({ self: this }, function* readNavigatorDefaults() {
      const initial = yield* Atom.get(this.cache);
      const epoch = expectedEpoch ?? initial.epoch;
      const requested = this.completed;

      return yield* this.lane.withPermit(this.work(this.readWithinLane(refresh, epoch, requested, isCurrent)));
    });
  }

  begin(settings: NavigatorDefaultsInput, epoch: number, writeAdmission: Effect.Effect<void> = Effect.void): NavigatorDefaultsWriteAttempt {
    return new NavigatorDefaultsWriteAttempt(
      settings,
      attempt =>
        this.lane.withPermit(
          this.work(
            Effect.gen({ self: this }, function* writeNavigatorDefaults() {
              yield* this.admit(epoch);
              yield* this.setWriting(true, epoch);
              yield* this.admit(epoch);
              yield* this.configuration.readSnapshot;
              yield* this.admit(epoch);
              yield* Effect.uninterruptibleMask(restore =>
                restore(attempt.dispatch(this.service, this.admit(epoch).pipe(Effect.andThen(writeAdmission)))).pipe(
                  Effect.onExit(result =>
                    Effect.suspend(() => {
                      const rejected =
                        Exit.isFailure(result) &&
                        Option.isSome(
                          Cause.findErrorOption(result.cause).pipe(Option.filter(error => error instanceof NavigatorDefaultsWriteRejected)),
                        );

                      return attempt.receipt._tag !== 'Prepared' && !rejected ? this.invalidateWithinEpoch(epoch) : Effect.void;
                    }),
                  ),
                ),
              );

              const refreshed = yield* Effect.exit(this.readWithinLane(true, epoch, this.completed));

              return Exit.isSuccess(refreshed)
                ? { _tag: 'Synchronized' as const, settings: refreshed.value }
                : { _tag: 'RefreshFailed' as const, error: refreshed.cause };
            }).pipe(Effect.ensuring(this.setWriting(false, epoch))),
          ),
        ),
      this.read(true, epoch),
    );
  }

  get dispose() {
    return Effect.andThen(
      Effect.sync(() => {
        this.active = false;
      }),
      this.clear,
    );
  }

  private admit(epoch: number) {
    return Effect.flatMap(Atom.get(this.cache), current => (this.active && current.epoch === epoch ? Effect.void : Effect.interrupt));
  }

  private invalidateWithinEpoch(epoch: number) {
    return Atom.update(this.cache, current => (this.active && current.epoch === epoch ? { ...current, revision: current.revision + 1 } : current));
  }

  private setWriting(writing: boolean, epoch: number) {
    return Atom.update(this.cache, current => (this.active && current.epoch === epoch ? { ...current, writing } : current));
  }

  private readWithinLane(refresh: boolean, epoch: number, requested: number, isCurrent?: () => boolean) {
    const admission = isCurrent ? Effect.suspend(() => (isCurrent() ? Effect.void : Effect.interrupt)) : Effect.void;
    let read: { previous: NavigatorDefaultsCache; waiting: NavigatorDefaultsCache['result'] } | undefined;

    return Effect.gen({ self: this }, function* synchronizeNavigatorDefaults() {
      read = undefined;
      yield* admission;
      yield* this.admit(epoch);
      const prerequisite = yield* Effect.exit(this.configuration.readSnapshot);
      yield* admission;
      yield* this.admit(epoch);
      const current = yield* Atom.get(this.cache);

      if (
        Exit.isSuccess(prerequisite) &&
        (!refresh || requested !== this.completed) &&
        current.settledRevision === current.revision &&
        !current.result.waiting
      ) {
        if (current.result._tag === 'Success') {
          return current.result.value;
        }

        if (current.result._tag === 'Failure') {
          return yield* Effect.failCause(current.result.cause);
        }
      }

      const revision = current.revision;
      const waiting = AsyncResult.waiting(current.result);
      read = { previous: current, waiting };
      yield* Atom.update(this.cache, latest => (this.active && latest.epoch === epoch ? { ...latest, result: waiting } : latest));

      yield* this.admit(epoch);
      yield* admission;

      let declined = false;
      const request = this.service.readFresh();
      const admittedRead = isCurrent
        ? request.pipe(
            Effect.provideService(GraphQLRequestAdmission, {
              enter: () => {
                if (!isCurrent()) {
                  declined = true;
                  throw new Error('Navigator defaults read was superseded');
                }
              },
            }),
          )
        : request;

      const result: Exit.Exit<NavigatorDefaultsValue, NavigatorDefaultsFailure> = Exit.isFailure(prerequisite)
        ? Exit.failCause(prerequisite.cause)
        : yield* Effect.exit(Effect.map(admittedRead, value => Object.freeze({ ...value })));

      if (declined) {
        return yield* Effect.interrupt;
      }

      if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
        return yield* result;
      }

      yield* admission;
      yield* this.admit(epoch);
      yield* Atom.update(this.cache, latest => {
        if (!this.active || latest.epoch !== epoch) {
          return latest;
        }

        this.completed++;

        return {
          ...latest,
          result: AsyncResult.fromExitWithPrevious(result, Option.some(latest.result)),
          acceptedRevision: latest.acceptedRevision + (Exit.isSuccess(result) ? 1 : 0),
          settledRevision: revision,
        };
      });

      yield* this.admit(epoch);

      return yield* result;
    }).pipe(
      Effect.onInterrupt(() =>
        Atom.update(this.cache, latest => {
          if (!this.active || latest.epoch !== epoch || !read || latest.result !== read.waiting) {
            return latest;
          }

          return isCurrent && !isCurrent()
            ? { ...latest, result: read.previous.result, settledRevision: read.previous.settledRevision }
            : {
                ...latest,
                result: AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(latest.result) }),
                settledRevision: -1,
              };
        }),
      ),
    );
  }
}
