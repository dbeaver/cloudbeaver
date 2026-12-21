/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Fiber, type Option, type Scope } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import type { EffectRuntimeService } from '../lifecycle/EffectRuntimeService.js';
import type { ServerSessionState } from './createServerSessionState.js';
import { serverSessionState } from './serverSessionState.js';
import type { SessionPermissionInputs } from './SessionPermissionInputs.js';

const refreshes = Atom.make(0).pipe(Atom.keepAlive);
export const sessionReadinessRevision = Atom.make(get => {
  const server = get(serverSessionState);
  return get(refreshes) + (server ? get(server.revision) : 0);
}).pipe(Atom.keepAlive);

export const acceptedSessionRevision = Atom.make(-1).pipe(Atom.keepAlive);

export function observeSessionReadiness(
  application: EffectRuntimeService['Service'],
  handlers: {
    readonly invalidated?: () => void;
    readonly accepted?: (session: EffectSession) => void;
  },
): () => void {
  let release: (() => void) | undefined;
  const stop = application.registry.subscribe(
    application.session,
    result => {
      const retired = !!release;
      release?.();
      release = undefined;

      if (retired) {
        handlers.invalidated?.();
      }

      if (result._tag !== 'Success' || !result.value.active) {
        return;
      }

      const session = result.value;
      const { registry } = session;
      const invalidate =
        handlers.invalidated &&
        registry.subscribe(sessionReadinessRevision, () => {
          if (session.active) {
            handlers.invalidated?.();
          }
        });

      const accept =
        handlers.accepted &&
        registry.subscribe(acceptedSessionRevision, revision => {
          if (session.active && revision === registry.get(sessionReadinessRevision)) {
            handlers.accepted?.(session);
          }
        });

      release = () => {
        accept?.();
        invalidate?.();
      };
    },
    { immediate: true },
  );

  return () => {
    stop();
    release?.();
    release = undefined;
  };
}

type Read = (force: boolean) => Effect.Effect<void, unknown>;
const reader = Atom.make<Read | null>(null).pipe(Atom.keepAlive);

export function readSessionReadiness(session: EffectSession, force = false): Effect.Effect<void, unknown> {
  return Effect.suspend(() => {
    const read = session.active && session.registry.get(reader);
    return read ? read(force).pipe(Effect.andThen(() => (session.active ? Effect.void : Effect.interrupt))) : Effect.interrupt;
  });
}

export function initializeSessionReadiness(
  server: ServerSessionState,
  inputs: Atom.Atom<Option.Option<SessionPermissionInputs>>,
  work: EffectSessionWork,
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  return Effect.gen(function* acquireSessionReadiness() {
    const registry = yield* AtomRegistry.AtomRegistry;
    const scope = yield* Effect.scope;
    const locale = Atom.make(get => get.some(inputs));
    let flight: { force: boolean; readonly result: Effect.Effect<void, unknown> } | undefined;

    const synchronize = Effect.gen(function* synchronizeReadiness() {
      const configuration = yield* Atom.get(serverConfigurationState);

      if (!configuration) {
        return yield* Effect.interrupt;
      }

      while (true) {
        const requested = yield* Atom.get(sessionReadinessRevision);

        if (yield* Atom.get(server.outdated)) {
          yield* configuration.readSnapshot;
        }

        const source = yield* Atom.getResult(locale, { suspendOnWaiting: true });
        yield* server.readSnapshot(source.currentLocale());

        if (requested !== (yield* Atom.get(sessionReadinessRevision))) {
          continue;
        }

        if (flight?.force) {
          yield* server.permissions.invalidate;
          yield* Atom.update(refreshes, value => value + 1);
        }

        const revision = requested + (flight?.force ? 1 : 0);

        if (revision !== (yield* Atom.get(sessionReadinessRevision))) {
          continue;
        }

        yield* Atom.set(acceptedSessionRevision, revision);

        return;
      }
    });

    const read: Read = force =>
      Effect.suspend(() => {
        if (flight) {
          flight.force ||= force;
          return flight.result;
        }

        if (!force && registry.get(acceptedSessionRevision) === registry.get(sessionReadinessRevision)) {
          return Effect.void;
        }

        const operation = work(Effect.provideService(synchronize, AtomRegistry.AtomRegistry, registry)).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              flight = undefined;
            }),
          ),
        );

        return Effect.uninterruptibleMask(restore =>
          Effect.flatMap(Effect.forkIn(Effect.interruptible(operation), scope, { startImmediately: false }), fiber => {
            flight = { force, result: Fiber.join(fiber) };
            return restore(flight.result);
          }),
        );
      });

    yield* Effect.acquireRelease(Atom.set(reader, read), () => Atom.set(reader, null));
  });
}
