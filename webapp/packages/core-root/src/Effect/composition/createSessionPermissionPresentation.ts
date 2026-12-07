/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { SessionError } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Option } from 'effect';
import { Atom, AsyncResult, AtomRegistry } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import type { ServerSessionState } from '../state/createServerSessionState.js';
import type { SessionPermissionInputs } from '../state/SessionPermissionInputs.js';

export function createSessionPermissionPresentation(session: ServerSessionState, work: EffectSessionWork) {
  const inputs = Atom.make(Option.none<SessionPermissionInputs>()).pipe(Atom.keepAlive);
  let active = true;

  const status = Atom.make(get => {
    get(session.revision);
    get(session.permissions.revision);

    return work(
      Effect.gen(function* loadPermissionPresentation() {
        const input = yield* get.some(inputs);

        if (input.isExpired()) {
          return yield* Effect.fail(new SessionError('Session expired'));
        }

        const configuration = get(serverConfigurationState);

        if (!configuration) {
          return yield* Effect.die(new Error('Server configuration bindings are not initialized'));
        }

        yield* get.result(configuration.query, { suspendOnWaiting: true });

        if (input.isExpired()) {
          return yield* Effect.fail(new SessionError('Session expired'));
        }

        yield* session.readSnapshot(input.currentLocale()).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              get(session.query);
            }),
          ),
        );

        if (input.isExpired()) {
          return yield* Effect.fail(new SessionError('Session expired'));
        }

        yield* session.permissions.readSnapshot.pipe(
          Effect.ensuring(
            Effect.sync(() => {
              get(session.permissions.query);
            }),
          ),
        );
      }),
    );
  }).pipe(Atom.keepAlive);

  const retry = (registry: AtomRegistry.AtomRegistry) => {
    if (!active || registry.get(status).waiting) {
      return;
    }

    const input = registry.get(inputs);

    if (Option.isNone(input) || input.value.isExpired()) {
      return;
    }

    Atom.batch(() => {
      const configuration = registry.get(serverConfigurationState);
      const configurationResult = configuration ? registry.get(configuration.query) : null;

      if (configuration && configurationResult?._tag === 'Failure' && !configurationResult.waiting) {
        registry.refresh(configuration.query);
      }

      Effect.runSync(
        Effect.provideService(
          registry.get(session.query)._tag === 'Failure' ? session.invalidate : session.permissions.invalidate,
          AtomRegistry.AtomRegistry,
          registry,
        ),
      );
    });

    registry.get(status);
  };

  const errors = new WeakMap<Cause.Cause<unknown>, LoadingError>();
  const failure = (cause: Cause.Cause<unknown>, registry: AtomRegistry.AtomRegistry) => {
    let error = errors.get(cause);

    if (!error) {
      error = new LoadingError(() => retry(registry), 'Application is unable to load resource', { cause: Cause.squash(cause) });
      errors.set(cause, error);
    }

    return AsyncResult.failure(Cause.fail(error));
  };

  const result = Atom.make(get => {
    const load = get(status);
    const snapshot = get(session.permissions.snapshot);

    if (load._tag === 'Failure' && !load.waiting) {
      return failure(load.cause, get.registry);
    }

    if (snapshot.result._tag === 'Failure' && !snapshot.result.waiting && !snapshot.needsRefresh) {
      return failure(snapshot.result.cause, get.registry);
    }

    if (Option.isSome(AsyncResult.value(snapshot.result))) {
      return AsyncResult.success(undefined, { waiting: load.waiting || snapshot.result.waiting });
    }

    return AsyncResult.initial(true);
  });

  return {
    inputs,
    status,
    result,
    permissions: session.permissions,
    dispose: () => {
      active = false;
    },
  };
}

export type SessionPermissionPresentation = ReturnType<typeof createSessionPermissionPresentation>;
