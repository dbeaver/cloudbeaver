/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { NetworkHandlerCatalog } from '../domain/NetworkHandlerCatalog.js';

export class NetworkHandlerCatalogSuperseded extends Error {}

interface Admission {
  readonly configuration: NonNullable<Atom.Type<typeof serverConfigurationState>>;
  readonly transport: GraphQLTransport['Service'];
  readonly revision: number;
}

export interface INetworkHandlerCatalogRead {
  readonly assertCurrent: () => void;
  readonly load: (force?: boolean) => Promise<readonly NetworkHandlerDescriptor[]>;
}

const empty: readonly NetworkHandlerDescriptor[] = Object.freeze([]);
export const networkHandlerCatalogAdmission = Atom.make<Admission | null>(get => {
  const configuration = get(serverConfigurationState);
  const transport = get(sessionGraphQLTransport);

  return configuration && transport ? { configuration, transport, revision: get(configuration.revision) } : null;
}).pipe(Atom.keepAlive);

interface CatalogRecord {
  readonly admission: Admission;
  readonly rows: readonly NetworkHandlerDescriptor[];
  readonly loaded: boolean;
  readonly loading: boolean;
  readonly exception: Error | null;
}

const record = Atom.make<CatalogRecord | null>(null).pipe(Atom.keepAlive);

export const emptyNetworkHandlerCatalog = { rows: empty, fresh: false, loaded: false, loading: false, exception: null };
export const networkHandlerCatalogSnapshot = Atom.make(get => {
  const previous = get(record);
  const current = get(networkHandlerCatalogAdmission);

  if (!current || !previous || previous.admission.transport !== current.transport) {
    return emptyNetworkHandlerCatalog;
  }

  const same = previous.admission === current;

  return {
    rows: previous.rows,
    loaded: previous.loaded,
    fresh: same && previous.loaded && !previous.loading && !previous.exception,
    loading: same && previous.loading,
    exception: same ? previous.exception : null,
  };
});

interface Flight {
  readonly admission: Admission;
  readonly promise: Promise<readonly NetworkHandlerDescriptor[]>;
}

const flights = new WeakMap<EffectSession, Flight>();

export function captureNetworkHandlerCatalog(session: EffectSession): INetworkHandlerCatalogRead {
  const { registry } = session;
  const captured = session.active ? registry.get(networkHandlerCatalogAdmission) : null;
  const isCurrent = () => captured !== null && session.active && registry.get(networkHandlerCatalogAdmission) === captured;
  const assertCurrent = () => {
    if (!isCurrent()) {
      throw new NetworkHandlerCatalogSuperseded('The network handler catalog read was superseded');
    }
  };

  function load(force = false): Promise<readonly NetworkHandlerDescriptor[]> {
    if (!captured || !isCurrent()) {
      return Promise.reject(new NetworkHandlerCatalogSuperseded('The network handler catalog session is unavailable'));
    }

    const flight = flights.get(session);

    if (flight?.admission === captured) {
      return flight.promise;
    }

    const view = registry.get(networkHandlerCatalogSnapshot);

    if (!force && view.fresh) {
      return Promise.resolve(view.rows);
    }

    const request = Effect.gen(function* readHandlers() {
      yield* Effect.yieldNow;
      yield* Effect.try(assertCurrent);
      yield* captured.configuration.readSnapshot;

      return yield* Effect.flatMap(NetworkHandlerCatalog, catalog => catalog.list()).pipe(
        Effect.provide(NetworkHandlerCatalog.layer),
        Effect.provide(captured.transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
      );
    });

    const previous = { admission: captured, rows: view.rows, loaded: view.loaded, loading: false, exception: null };
    const promise = Effect.runPromise(session.run(request))
      .then(
        handlers => {
          assertCurrent();

          const rows = Object.freeze(structuredClone(handlers) as unknown as NetworkHandlerDescriptor[]);
          registry.set(record, { ...previous, rows, loaded: true });

          return rows;
        },
        cause => {
          assertCurrent();

          const exception = cause instanceof Error ? cause : new Error(String(cause), { cause });
          registry.set(record, { ...previous, exception });

          throw exception;
        },
      )
      .finally(() => {
        if (flights.get(session)?.promise === promise) {
          flights.delete(session);
        }
      });

    flights.set(session, { admission: captured, promise });
    registry.set(record, { ...previous, loading: true });

    return promise;
  }

  return { assertCurrent, load };
}
