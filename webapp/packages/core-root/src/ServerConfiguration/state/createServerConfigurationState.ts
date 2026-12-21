/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ServerConfigFragment } from '@cloudbeaver/core-sdk';
import { type Context, Effect, Layer, Option, Result } from 'effect';
import { Atom, AsyncResult, type AtomRegistry } from 'effect/reactivity';

import { ServerConfiguration } from '../domain/ServerConfiguration.js';
import type { EffectSessionWork } from '../../Effect/lifecycle/createScopedWork.js';
import type { ConfigurationCommand } from './ConfigurationCommand.js';
import {
  type ConfigurationValue,
  ConfigurationWriteAttempt,
  type ConfigurationWriteFailure,
  type ConfigurationWriteOutcome,
} from './ConfigurationWriteAttempt.js';

type ReadFailure = Effect.Error<ReturnType<Context.Service.Shape<typeof ServerConfiguration>['readFresh']>>;
type ConfigurationRead = Effect.Effect<ConfigurationValue, ReadFailure, AtomRegistry.AtomRegistry>;

export type ServerConfigurationState = {
  readonly query: Atom.Atom<AsyncResult.AsyncResult<ConfigurationValue, ReadFailure>>;
  readonly display: Atom.Writable<ServerConfigFragment | null>;
  readonly distributed: Atom.Atom<boolean>;
  readonly revision: Atom.Writable<number>;
  readonly readSnapshot: ConfigurationRead;
  readonly refreshSnapshot: ConfigurationRead;
  readonly readFresh: ConfigurationRead;
  readonly invalidate: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly write: Atom.Atom<AsyncResult.AsyncResult<ConfigurationWriteOutcome, ConfigurationWriteFailure>>;
  readonly productSettingsWrite: Atom.Writable<{ readonly attempt: ConfigurationWriteAttempt; readonly running: boolean } | null>;
  readonly mutation: () => Atom.AtomResultFn<ConfigurationCommand, ConfigurationWriteOutcome, ConfigurationWriteFailure>;
  readonly begin: (command: ConfigurationCommand, admission?: Effect.Effect<void>) => ConfigurationWriteAttempt;
  readonly beginProductSettingsWrite: (configuration: Readonly<Record<string, unknown>>, admit: () => void) => ConfigurationWriteAttempt;
  readonly execute: (command: ConfigurationCommand) => ConfigurationWriteAttempt['execute'];
};

export function createServerConfigurationState(layer: Layer.Layer<ServerConfiguration>, work: EffectSessionWork): ServerConfigurationState {
  const runtime = Atom.runtime(layer).pipe(Atom.keepAlive);
  const revision = Atom.make(0).pipe(Atom.keepAlive);
  const invalidate = Atom.update(revision, value => value + 1);

  const query = runtime
    .atom(get => {
      get(revision);
      return work(ServerConfiguration.use(service => service.readFresh()));
    })
    .pipe(Atom.keepAlive);

  const distributed = Atom.map(query, result => Option.getOrNull(AsyncResult.value(result))?.distributed ?? false);
  const display = Atom.make<ServerConfigFragment | null>(null).pipe(Atom.keepAlive);
  const readSnapshot = Atom.getResult(query, { suspendOnWaiting: true });

  const latestAttempt = Atom.make<ConfigurationWriteAttempt | null>(null).pipe(Atom.keepAlive);
  const productSettingsWrite = Atom.make<{ readonly attempt: ConfigurationWriteAttempt; readonly running: boolean } | null>(null).pipe(
    Atom.keepAlive,
  );

  const write = Atom.make(get => {
    const attempt = get(latestAttempt);
    return attempt ? get(attempt.result) : AsyncResult.initial<ConfigurationWriteOutcome, ConfigurationWriteFailure>();
  });

  const performMutation = (attempt: ConfigurationWriteAttempt) =>
    work(
      Effect.gen(function* mutateServerConfiguration() {
        yield* Atom.set(latestAttempt, attempt);
        const services = yield* Atom.getResult(runtime);
        const service = yield* Effect.provideContext(ServerConfiguration, services);
        yield* Effect.uninterruptibleMask(restore =>
          restore(attempt.dispatch(service)).pipe(
            Effect.andThen(invalidate),
            Effect.onInterrupt(() => (attempt.receipt._tag === 'RequestEntered' || attempt.acknowledged ? invalidate : Effect.void)),
          ),
        );

        const synchronization = yield* Effect.result(Atom.getResult(query, { suspendOnWaiting: true }));

        return Result.isSuccess(synchronization)
          ? { _tag: 'Synchronized' as const, configuration: synchronization.success }
          : { _tag: 'RefreshFailed' as const, error: synchronization.failure };
      }),
    );

  const mutation = () => runtime.fn((command: ConfigurationCommand) => Effect.suspend(() => begin(command).execute));

  const refreshSnapshot = Effect.gen(function* refreshServerConfiguration() {
    const snapshot = yield* Atom.get(query);

    if (!snapshot.waiting) {
      if (snapshot._tag === 'Success') {
        yield* invalidate;
      } else if (snapshot._tag === 'Failure') {
        yield* Atom.refresh(query);
      }
    }

    return yield* readSnapshot;
  });

  const begin = (command: ConfigurationCommand, admission: Effect.Effect<void> = Effect.void): ConfigurationWriteAttempt =>
    new ConfigurationWriteAttempt(command, performMutation, work(refreshSnapshot), admission);

  const beginProductSettingsWrite = (configuration: Readonly<Record<string, unknown>>, admit: () => void) =>
    new ConfigurationWriteAttempt({ _tag: 'UpdateProduct', configuration }, performMutation, work(refreshSnapshot), Effect.sync(admit), admit);

  return {
    query,
    display,
    distributed,
    write,
    productSettingsWrite,
    mutation,
    revision,
    readSnapshot,
    refreshSnapshot,
    readFresh: work(
      Effect.flatMap(Atom.getResult(runtime), services =>
        Effect.provideContext(
          ServerConfiguration.use(service => service.readFresh()),
          services,
        ),
      ),
    ),
    begin,
    beginProductSettingsWrite,
    execute: (command: ConfigurationCommand) => Effect.suspend(() => begin(command).execute),
    invalidate,
  };
}
