/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { setDefaultNavigatorSettings } from '@cloudbeaver/core-sdk/effect/root';
import { Cause, type Context, Deferred, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import { ConfigurationWriteReceipt } from '../../ServerConfiguration/domain/ConfigurationWriteReceipt.js';
import type { ConfigurationWriteProgress } from '../../ServerConfiguration/state/ConfigurationWriteAttempt.js';
import type { ServerConfigurationState } from '../../ServerConfiguration/state/createServerConfigurationState.js';
import type { ServerNavigatorDefaults } from '../domain/ServerNavigatorDefaults.js';
import { NavigatorDefaultsWriteRejected } from '../domain/errors/NavigatorDefaultsWriteRejected.js';

type NavigatorService = Context.Service.Shape<typeof ServerNavigatorDefaults>;
export type NavigatorDefaultsInput = setDefaultNavigatorSettings.Variables['settings'];
export type NavigatorDefaultsValue = Effect.Success<ReturnType<NavigatorService['readFresh']>>;
export type NavigatorDefaultsFailure =
  | Effect.Error<ReturnType<NavigatorService['write']>>
  | Effect.Error<ReturnType<NavigatorService['readFresh']>>
  | Effect.Error<ServerConfigurationState['readSnapshot']>
  | Error;

export type NavigatorDefaultsWriteOutcome =
  { readonly _tag: 'Synchronized'; readonly settings: NavigatorDefaultsValue } | { readonly _tag: 'RefreshFailed'; readonly error: unknown };

export class NavigatorDefaultsWriteAttempt {
  private readonly prepared: NavigatorDefaultsInput;
  private progress: ConfigurationWriteProgress = Object.freeze({ _tag: 'Prepared' });
  readonly status = Atom.make<ConfigurationWriteProgress>(this.progress).pipe(Atom.keepAlive);
  readonly result = Atom.make<AsyncResult.AsyncResult<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure>>(AsyncResult.initial()).pipe(
    Atom.keepAlive,
  );
  private started = false;
  private readonly completed = Deferred.makeUnsafe<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure>();
  private readonly synchronization = Semaphore.makeUnsafe(1);

  constructor(
    settings: NavigatorDefaultsInput,
    private readonly perform: (
      attempt: NavigatorDefaultsWriteAttempt,
    ) => Effect.Effect<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure, AtomRegistry.AtomRegistry>,
    private readonly refresh: Effect.Effect<NavigatorDefaultsValue, NavigatorDefaultsFailure, AtomRegistry.AtomRegistry>,
  ) {
    this.prepared = structuredClone(settings);
  }

  get receipt(): ConfigurationWriteProgress {
    return this.progress;
  }

  get acknowledged(): boolean {
    return this.progress._tag === 'Acknowledged' || this.progress._tag === 'RefreshFailed' || this.progress._tag === 'Synchronized';
  }

  get execute(): Effect.Effect<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure, AtomRegistry.AtomRegistry> {
    return Effect.uninterruptibleMask(restore =>
      Effect.suspend(() => {
        if (this.started) {
          return restore(Deferred.await(this.completed));
        }

        this.started = true;

        return Effect.gen({ self: this }, function* ownNavigatorDefaultsWriteAttempt() {
          const result = yield* Effect.exit(
            Atom.set(this.result, AsyncResult.waiting(AsyncResult.initial())).pipe(Effect.andThen(restore(Effect.suspend(() => this.perform(this))))),
          );

          yield* this.finish(result);
          yield* Atom.set(this.result, AsyncResult.fromExit(result));

          return yield* result;
        }).pipe(Effect.onExit(result => Deferred.done(this.completed, result)));
      }),
    );
  }

  dispatch(service: NavigatorService, admission: Effect.Effect<void, never, AtomRegistry.AtomRegistry>) {
    return Effect.gen({ self: this }, function* dispatchNavigatorDefaultsAttempt() {
      const registry = yield* AtomRegistry.AtomRegistry;

      return yield* Effect.suspend(() => service.write({ settings: structuredClone(this.prepared) })).pipe(
        Effect.provideService(ConfigurationWriteReceipt, {
          enter: Effect.provideService(
            admission.pipe(Effect.andThen(this.publish({ _tag: 'RequestEntered' })), Effect.andThen(admission)),
            AtomRegistry.AtomRegistry,
            registry,
          ),
          acknowledge: Effect.provideService(this.publish({ _tag: 'Acknowledged' }), AtomRegistry.AtomRegistry, registry),
        }),
      );
    });
  }

  get synchronize(): Effect.Effect<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure, AtomRegistry.AtomRegistry> {
    return Effect.gen({ self: this }, function* synchronizeAcknowledgedNavigatorDefaultsWrite() {
      if (!this.started) {
        return yield* Effect.fail(new Error('Navigator defaults write has not started'));
      }

      yield* Effect.exit(Deferred.await(this.completed));

      return yield* this.synchronization.withPermit(
        Effect.uninterruptibleMask(restore =>
          Effect.suspend(() => {
            if (!this.acknowledged) {
              return Effect.fail(new Error('Navigator defaults write has no acknowledged receipt'));
            }

            return Effect.flatMap(Effect.exit(restore(this.refresh)), result => {
              const outcome: NavigatorDefaultsWriteOutcome = Exit.isSuccess(result)
                ? { _tag: 'Synchronized', settings: result.value }
                : { _tag: 'RefreshFailed', error: result.cause };

              return this.publish(Exit.isSuccess(result) ? { _tag: 'Synchronized' } : { _tag: 'RefreshFailed', cause: result.cause }).pipe(
                Effect.andThen(Atom.set(this.result, AsyncResult.success(outcome))),
                Effect.as(outcome),
              );
            });
          }),
        ),
      );
    });
  }

  private finish(result: Exit.Exit<NavigatorDefaultsWriteOutcome, NavigatorDefaultsFailure>) {
    return Effect.suspend(() => {
      if (Exit.isSuccess(result)) {
        return this.publish(result.value._tag === 'Synchronized' ? { _tag: 'Synchronized' } : { _tag: 'RefreshFailed', cause: result.value.error });
      }

      if (this.acknowledged) {
        return this.publish({ _tag: 'RefreshFailed', cause: result.cause });
      }

      const error = Cause.findErrorOption(result.cause);

      if (Option.isSome(error) && error.value instanceof NavigatorDefaultsWriteRejected) {
        return this.publish({ _tag: 'Rejected', reason: 'ServerRejected', cause: result.cause });
      }

      return this.publish(
        this.progress._tag === 'Prepared'
          ? { _tag: 'Rejected', reason: 'NotEntered', cause: result.cause }
          : { _tag: 'Uncertain', cause: result.cause },
      );
    });
  }

  private publish(progress: ConfigurationWriteProgress): Effect.Effect<void, never, AtomRegistry.AtomRegistry> {
    return Effect.flatMap(AtomRegistry.AtomRegistry, registry =>
      Effect.sync(() => {
        this.progress = Object.freeze(progress);
        registry.set(this.status, this.progress);
      }),
    );
  }
}
