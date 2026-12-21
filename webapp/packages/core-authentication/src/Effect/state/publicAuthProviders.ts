/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit, Fiber } from 'effect';
import { Atom } from 'effect/reactivity';

import type { AuthProvider } from '../../AuthProvider.js';
import { sessionAuthentication } from '../composition/sessionAuthentication.js';
import { AuthenticationProviders } from '../domain/AuthenticationProviders.js';

export class PublicAuthProvidersSuperseded extends Error {}

const revision = Atom.make(0).pipe(Atom.keepAlive);
const admission = Atom.make(get => {
  const authentication = get(sessionAuthentication);
  const configuration = get(serverConfigurationState);

  if (!authentication || !configuration) {
    return null;
  }

  return { authentication, configuration, configRevision: get(configuration.revision), revision: get(revision) };
}).pipe(Atom.keepAlive);

export interface IPublicAuthProviderSnapshot {
  readonly rows: readonly AuthProvider[];
  readonly loaded: boolean;
  readonly fresh: boolean;
  readonly loading: boolean;
  readonly exception: Error | null;
}

export const emptyPublicAuthProviders: IPublicAuthProviderSnapshot = {
  rows: Object.freeze([]),
  loaded: false,
  fresh: false,
  loading: false,
  exception: null,
};

type Admission = NonNullable<Atom.Type<typeof admission>>;
const record = Atom.make<{ readonly admission: Admission; readonly snapshot: IPublicAuthProviderSnapshot } | null>(null).pipe(Atom.keepAlive);

export const publicAuthProviders = Atom.make(get => {
  const current = get(admission);
  const previous = get(record);

  if (!current || !previous || previous.admission.authentication !== current.authentication) {
    return emptyPublicAuthProviders;
  }

  if (previous.admission === current) {
    return previous.snapshot;
  }

  return { ...emptyPublicAuthProviders, rows: previous.snapshot.rows, loaded: previous.snapshot.loaded };
}).pipe(Atom.keepAlive);

type Rows = readonly AuthProvider[];
type Flight = {
  readonly callers: Set<() => boolean>;
  readonly fiber: Fiber.Fiber<Rows, unknown>;
};

const pendingRead = Atom.make(get => {
  const owner = get(admission);
  return { owner, flight: undefined as Flight | undefined };
}).pipe(Atom.keepAlive);

const superseded = () => new PublicAuthProvidersSuperseded('The public authentication provider read was superseded');

function fetchProviders(session: EffectSession, captured: Admission, force: boolean, admitted: () => boolean) {
  const enter = () => {
    if (!admitted()) {
      throw superseded();
    }
  };

  return session.run(
    Effect.gen(function* fetchProviderCatalog() {
      yield* Effect.try(enter);
      const config = yield* Atom.get(captured.configuration.query);
      yield* force && config._tag === 'Failure' && !config.waiting ? captured.configuration.refreshSnapshot : captured.configuration.readSnapshot;
      yield* Effect.try(enter);
      const value = yield* Effect.flatMap(AuthenticationProviders, catalog => catalog.readFresh()).pipe(
        Effect.provide(captured.authentication),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
      );

      return Object.freeze(structuredClone(value) as unknown as AuthProvider[]);
    }),
  );
}

export function readPublicAuthProviders(session: EffectSession, force = false, isCurrent: () => boolean = () => true): Effect.Effect<Rows, unknown> {
  const { registry } = session;
  return session.activate(
    Effect.uninterruptibleMask(restore =>
      Effect.gen(function* shareProviderCatalog() {
        const slot = registry.get(pendingRead);
        const captured = slot.owner;
        const current = () => session.active && registry.get(pendingRead) === slot && isCurrent();

        if (!captured || !current()) {
          return yield* Effect.fail(superseded());
        }

        const previous = registry.get(publicAuthProviders);

        if (!slot.flight && !force && previous.fresh) {
          return previous.rows;
        }

        if (!slot.flight) {
          const callers = new Set([current]);
          const admitted = () => Array.from(callers).some(valid => valid());
          const request = fetchProviders(session, captured, force, admitted).pipe(
            Effect.onExit(exit =>
              Effect.sync(() => {
                if (slot.flight?.callers !== callers) {
                  return;
                }

                slot.flight = undefined;

                if (!session.active || registry.get(pendingRead) !== slot) {
                  return;
                }

                let snapshot = previous;

                if (admitted()) {
                  if (Exit.isSuccess(exit)) {
                    snapshot = { ...emptyPublicAuthProviders, rows: exit.value, loaded: true, fresh: true };
                  } else if (!Cause.hasInterruptsOnly(exit.cause)) {
                    const cause = Cause.squash(exit.cause);
                    const exception = cause instanceof Error ? cause : new Error(String(cause), { cause });
                    snapshot = { ...previous, loading: false, fresh: false, exception };
                  }
                }

                registry.set(record, { admission: captured, snapshot });
              }),
            ),
          );

          const fiber = yield* Effect.forkScoped(Effect.interruptible(request), { startImmediately: false });
          slot.flight = { callers, fiber };
          registry.set(record, { admission: captured, snapshot: { ...previous, loading: true, exception: null } });
        }

        const flight = slot.flight;
        flight.callers.add(current);
        const exit = yield* Effect.exit(restore(Fiber.join(flight.fiber))).pipe(
          Effect.ensuring(
            Effect.suspend(() => {
              flight.callers.delete(current);
              return !flight.callers.size && slot.flight === flight ? Fiber.interrupt(flight.fiber) : Effect.void;
            }),
          ),
        );

        if (!current()) {
          return yield* Effect.fail(superseded());
        }

        return yield* exit;
      }),
    ),
  );
}

export function loadPublicAuthProviders(session: EffectSession, force = false, isCurrent?: () => boolean): Promise<Rows> {
  return Effect.runPromise(readPublicAuthProviders(session, force, isCurrent));
}

export function invalidatePublicAuthProviders(session: EffectSession, deletedId?: string): void {
  if (!session.active) {
    return;
  }

  const { registry } = session;

  Atom.batch(() => {
    registry.update(revision, value => value + 1);

    if (deletedId !== undefined) {
      registry.update(
        record,
        current =>
          current && {
            ...current,
            snapshot: {
              ...current.snapshot,
              rows: Object.freeze(
                current.snapshot.rows.map(provider => {
                  const configurations = provider.configurations;

                  if (!provider.configurable || !configurations?.some(configuration => configuration.id === deletedId)) {
                    return provider;
                  }

                  return { ...provider, configurations: configurations.filter(configuration => configuration.id !== deletedId) };
                }),
              ),
            },
          },
      );
    }
  });
}
