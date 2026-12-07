/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Layer } from 'effect';
import { Atom } from 'effect/reactivity';

import type { AuthProvider } from '../../AuthProvider.js';
import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { AuthenticationProviders } from '../domain/AuthenticationProviders.js';

export class PublicAuthProvidersSuperseded extends Error {}

const capability = AuthenticationProviders.layer.pipe(Layer.provide(AuthenticationApi.layer));
const revision = Atom.make(0).pipe(Atom.keepAlive);
const admission = Atom.make(get => {
  const transport = get(sessionGraphQLTransport);
  const configuration = get(serverConfigurationState);

  if (!transport || !configuration) {
    return null;
  }

  return { transport, configuration, configRevision: get(configuration.revision), revision: get(revision) };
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

  if (!current || !previous || previous.admission.transport !== current.transport) {
    return emptyPublicAuthProviders;
  }

  if (previous.admission === current) {
    return previous.snapshot;
  }

  return { ...emptyPublicAuthProviders, rows: previous.snapshot.rows, loaded: previous.snapshot.loaded };
}).pipe(Atom.keepAlive);

interface Flight {
  readonly admission: Admission;
  readonly callers: Set<() => boolean>;
  readonly denied: boolean;
  readonly promise: Promise<readonly AuthProvider[]>;
}

const flights = new WeakMap<EffectSession, Flight>();
const alwaysCurrent = () => true;
const superseded = () => new PublicAuthProvidersSuperseded('The public authentication provider read was superseded');

export function loadPublicAuthProviders(session: EffectSession, force = false, isCurrent?: () => boolean): Promise<readonly AuthProvider[]> {
  const { registry } = session;
  const captured = session.active ? registry.get(admission) : null;

  if (!captured) {
    return Promise.reject(new PublicAuthProvidersSuperseded('The public authentication provider session is unavailable'));
  }

  const ownsRead = isCurrent ?? alwaysCurrent;

  if (!ownsRead()) {
    return Promise.reject(superseded());
  }

  const assertAdmission = () => {
    if (!session.active || registry.get(admission) !== captured) {
      throw superseded();
    }
  };

  const assertCaller = () => {
    assertAdmission();

    if (!ownsRead()) {
      throw superseded();
    }
  };

  const observe = (promise: Promise<readonly AuthProvider[]>) =>
    isCurrent
      ? promise.then(
          rows => {
            assertCaller();
            return rows;
          },
          cause => {
            assertCaller();
            throw cause;
          },
        )
      : promise;

  const pending = flights.get(session);

  if (pending?.admission === captured) {
    if (pending.denied) {
      return pending.promise.catch(() => {
        assertCaller();
        return loadPublicAuthProviders(session, force, isCurrent);
      });
    }

    pending.callers.add(ownsRead);

    return observe(pending.promise);
  }

  const previous = registry.get(publicAuthProviders);

  if (!force && previous.fresh) {
    return observe(Promise.resolve(previous.rows));
  }

  const callers = new Set([ownsRead]);
  const hasCaller = () => {
    for (const isCurrent of callers) {
      if (isCurrent()) {
        return true;
      }
    }

    return false;
  };

  let denied = false;
  const enter = () => {
    assertAdmission();

    if (!hasCaller()) {
      denied = true;
      throw superseded();
    }
  };

  const settle = () => {
    assertAdmission();

    if (denied || !hasCaller()) {
      denied = true;
      registry.set(record, { admission: captured, snapshot: previous });
      throw superseded();
    }
  };

  const request = Effect.gen(function* readPublicAuthProviders() {
    yield* Effect.yieldNow;
    yield* Effect.try(enter);
    const config = yield* Atom.get(captured.configuration.query);
    yield* force && config._tag === 'Failure' && !config.waiting ? captured.configuration.refreshSnapshot : captured.configuration.readSnapshot;

    yield* Effect.try(enter);

    return yield* Effect.flatMap(AuthenticationProviders, catalog => catalog.readFresh()).pipe(
      Effect.provide(capability),
      Effect.provide(captured.transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
    );
  });

  const promise = Effect.runPromise(session.run(request))
    .then(
      value => {
        settle();
        const rows = Object.freeze(structuredClone(value) as unknown as AuthProvider[]);
        registry.set(record, { admission: captured, snapshot: { ...emptyPublicAuthProviders, rows, loaded: true, fresh: true } });
        assertAdmission();

        return rows;
      },
      cause => {
        settle();
        const exception = cause instanceof Error ? cause : new Error(String(cause), { cause });
        registry.set(record, { admission: captured, snapshot: { ...previous, loading: false, fresh: false, exception } });
        throw exception;
      },
    )
    .finally(() => {
      if (flights.get(session)?.promise === promise) {
        flights.delete(session);
      }
    });

  flights.set(session, {
    admission: captured,
    callers,
    get denied() {
      return denied;
    },
    promise,
  });

  registry.set(record, { admission: captured, snapshot: { ...previous, loading: true, exception: null } });

  return observe(promise);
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
