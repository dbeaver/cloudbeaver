/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { connectionMetadataSource, readConnectionEvidence, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetConnectionImportDriverConfigurationGraphQLGroup, type DriverConfiguration } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

interface IImportDriverConfiguration {
  readonly configuration: DriverConfiguration | null;
  readonly loading: boolean;
}

const missing: IImportDriverConfiguration = { configuration: null, loading: false };
const unavailable = Atom.make(missing);
const queries = new WeakMap<EffectSession, (key: string) => Atom.Atom<IImportDriverConfiguration>>();

function createQuery(session: EffectSession, key: IConnectionInfoParams): Atom.Atom<IImportDriverConfiguration> {
  const source = connectionMetadataSource(key);
  const read = Atom.make(get => {
    const version = get(source);
    return session.run(
      Effect.gen(function* readConfiguration() {
        yield* Effect.yieldNow;

        if (version.blocked || !session.active) {
          return { version, configuration: null };
        }

        const { connection, isCurrent } = yield* readConnectionEvidence(session, key);

        if (!connection.connected || !isCurrent() || session.registry.get(source) !== version) {
          return { version, configuration: null };
        }

        const enter = () => {
          if (!isCurrent() || session.registry.get(source) !== version) {
            throw new Error('The import connection was superseded');
          }
        };

        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The import connection has no transport'));
        }

        const result = yield* GraphQLClient.make(GetConnectionImportDriverConfigurationGraphQLGroup).pipe(
          Effect.flatMap(api => api.getConnectionImportDriverConfiguration(key)),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );

        yield* Effect.try(enter);
        const match = result.connections.find(item => item.id === key.connectionId && item.projectId === key.projectId);

        if (!match?.driverConfiguration) {
          return yield* Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
        }

        return { version, configuration: match.driverConfiguration };
      }),
    );
  });

  return Atom.make(get => {
    if (!session.active || get.registry !== session.registry) {
      return missing;
    }

    const version = get(source);

    if (version.blocked) {
      return missing;
    }

    const result = get(read);

    return {
      configuration: result._tag === 'Success' && result.value.version === version ? result.value.configuration : null,
      loading: result._tag === 'Initial' || result.waiting,
    };
  });
}

export function importDriverConfigurationQuery(session: EffectSession | null, key: IConnectionInfoParams): Atom.Atom<IImportDriverConfiguration> {
  if (!session?.active) {
    return unavailable;
  }

  let byConnection = queries.get(session);

  if (!byConnection) {
    byConnection = Atom.family((identity: string) => createQuery(session, JSON.parse(identity) as IConnectionInfoParams));
    queries.set(session, byConnection);
  }

  return byConnection(JSON.stringify({ projectId: key.projectId, connectionId: key.connectionId }));
}

export function useImportDriverConfiguration(key: IConnectionInfoParams): IImportDriverConfiguration {
  const session = useEffectSession();
  return useAtomValue(importDriverConfigurationQuery(session, key));
}
