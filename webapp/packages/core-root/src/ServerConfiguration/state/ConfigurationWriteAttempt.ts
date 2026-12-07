/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, type Context, Deferred, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import type { ServerConfiguration } from '../domain/ServerConfiguration.js';
import { ConfigurationWriteReceipt } from '../domain/ConfigurationWriteReceipt.js';
import { ConfigurationWriteRejected } from '../domain/errors/ConfigurationWriteRejected.js';
import type { ConfigurationCommand } from './ConfigurationCommand.js';

type ConfigurationService = Context.Service.Shape<typeof ServerConfiguration>;
export type ConfigurationValue = Effect.Success<ReturnType<ConfigurationService['readFresh']>>;
export type ConfigurationWriteFailure =
  | Effect.Error<ReturnType<ConfigurationService['configure']>>
  | Effect.Error<ReturnType<ConfigurationService['updateProduct']>>
  | Effect.Error<ReturnType<ConfigurationService['readFresh']>>
  | Error;

export type ConfigurationWriteOutcome =
  { readonly _tag: 'Synchronized'; readonly configuration: ConfigurationValue } | { readonly _tag: 'RefreshFailed'; readonly error: unknown };

export type ConfigurationWriteProgress =
  | { readonly _tag: 'Prepared' }
  | { readonly _tag: 'RequestEntered' }
  | { readonly _tag: 'Acknowledged' }
  | { readonly _tag: 'Rejected'; readonly reason: 'NotEntered' | 'ServerRejected'; readonly cause: Cause.Cause<unknown> }
  | { readonly _tag: 'Uncertain'; readonly cause: Cause.Cause<unknown> }
  | { readonly _tag: 'RefreshFailed'; readonly cause: unknown }
  | { readonly _tag: 'Synchronized' };

export class ConfigurationWriteAttempt {
  private readonly prepared: ConfigurationCommand;
  private progress: ConfigurationWriteProgress = Object.freeze({ _tag: 'Prepared' });
  readonly status = Atom.make<ConfigurationWriteProgress>(this.progress).pipe(Atom.keepAlive);
  readonly result = Atom.make<AsyncResult.AsyncResult<ConfigurationWriteOutcome, ConfigurationWriteFailure>>(AsyncResult.initial()).pipe(
    Atom.keepAlive,
  );
  private started = false;
  private readonly completed = Deferred.makeUnsafe<ConfigurationWriteOutcome, ConfigurationWriteFailure>();
  private readonly synchronization = Semaphore.makeUnsafe(1);

  constructor(
    command: ConfigurationCommand,
    private readonly perform: (
      attempt: ConfigurationWriteAttempt,
    ) => Effect.Effect<ConfigurationWriteOutcome, ConfigurationWriteFailure, AtomRegistry.AtomRegistry>,
    private readonly refresh: Effect.Effect<ConfigurationValue, ConfigurationWriteFailure, AtomRegistry.AtomRegistry>,
    private readonly admission: Effect.Effect<void> = Effect.void,
    private readonly admitProductDispatch?: () => void,
  ) {
    this.prepared = structuredClone(command);
  }

  get receipt(): ConfigurationWriteProgress {
    return this.progress;
  }

  get acknowledged(): boolean {
    return this.progress._tag === 'Acknowledged' || this.progress._tag === 'RefreshFailed' || this.progress._tag === 'Synchronized';
  }

  get execute(): Effect.Effect<ConfigurationWriteOutcome, ConfigurationWriteFailure, AtomRegistry.AtomRegistry> {
    return Effect.uninterruptibleMask(restore =>
      Effect.suspend(() => {
        if (this.started) {
          return restore(Deferred.await(this.completed));
        }

        this.started = true;

        return Effect.gen({ self: this }, function* ownConfigurationWriteAttempt() {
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

  dispatch(service: ConfigurationService) {
    return Effect.gen({ self: this }, function* dispatchConfigurationAttempt() {
      const registry = yield* AtomRegistry.AtomRegistry;
      const admitProductDispatch = this.prepared._tag === 'UpdateProduct' ? this.admitProductDispatch : undefined;
      const request = Effect.suspend(() =>
        this.prepared._tag === 'Configure'
          ? service.configure(structuredClone(this.prepared.configuration))
          : service.updateProduct(structuredClone(this.prepared.configuration)),
      );

      return yield* request.pipe(
        Effect.provideService(ConfigurationWriteReceipt, {
          enter: Effect.provideService(
            this.admission.pipe(Effect.andThen(this.publish({ _tag: 'RequestEntered' })), Effect.andThen(this.admission)),
            AtomRegistry.AtomRegistry,
            registry,
          ),
          enterAtFetch: admitProductDispatch && (() => this.enterProductFetch(admitProductDispatch)),
          acknowledge: Effect.provideService(this.publish({ _tag: 'Acknowledged' }), AtomRegistry.AtomRegistry, registry),
        }),
      );
    });
  }

  private enterProductFetch(admit: () => void): void {
    if (this.progress._tag !== 'Prepared') {
      throw new Error('Product settings request has already entered the transport');
    }

    admit();
    this.progress = Object.freeze({ _tag: 'RequestEntered' });
  }

  get synchronize(): Effect.Effect<ConfigurationWriteOutcome, ConfigurationWriteFailure, AtomRegistry.AtomRegistry> {
    return Effect.gen({ self: this }, function* synchronizeAcknowledgedConfigurationWrite() {
      if (!this.started) {
        return yield* Effect.fail(new Error('Configuration write has not started'));
      }

      yield* Effect.exit(Deferred.await(this.completed));

      return yield* this.synchronization.withPermit(
        Effect.uninterruptibleMask(restore =>
          Effect.suspend(() => {
            if (!this.acknowledged) {
              return Effect.fail(new Error('Configuration write has no acknowledged receipt'));
            }

            return Effect.flatMap(Effect.exit(restore(this.refresh)), result => {
              const outcome: ConfigurationWriteOutcome = Exit.isSuccess(result)
                ? { _tag: 'Synchronized', configuration: result.value }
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

  private finish(result: Exit.Exit<ConfigurationWriteOutcome, ConfigurationWriteFailure>) {
    return Effect.suspend(() => {
      if (Exit.isSuccess(result)) {
        return this.publish(result.value._tag === 'Synchronized' ? { _tag: 'Synchronized' } : { _tag: 'RefreshFailed', cause: result.value.error });
      }

      if (this.acknowledged) {
        return this.publish({ _tag: 'RefreshFailed', cause: result.cause });
      }

      const error = Cause.findErrorOption(result.cause);

      if (Option.isSome(error) && error.value instanceof ConfigurationWriteRejected) {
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
