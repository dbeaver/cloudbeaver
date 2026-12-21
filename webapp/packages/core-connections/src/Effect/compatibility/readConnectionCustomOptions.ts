/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DatabaseConnectionCustomOptionsFragment, DriverConfigurationType } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type getUserConnectionsCustomOptions, GetUserConnectionsCustomOptionsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';
import { makeConnectionMetadataQuery } from '../state/makeConnectionMetadataQuery.js';

export type ConnectionInfoCustomOptions = DatabaseConnectionCustomOptionsFragment;

const client = GraphQLClient.make(GetUserConnectionsCustomOptionsGraphQLGroup);

export function readConnectionCustomOptions(
  session: EffectSession,
  variables: getUserConnectionsCustomOptions.Variables,
  enter: () => void,
): Effect.Effect<ConnectionInfoCustomOptions[], unknown> {
  return session.run(
    Effect.gen(function* loadConnectionOptions() {
      const transport = yield* Atom.get(sessionGraphQLTransport);

      if (!transport) {
        return yield* Effect.fail(new Error('The connection options session has no GraphQL transport'));
      }

      return yield* fetchConnectionOptions(transport, variables, enter);
    }),
  );
}

export const connectionCustomOptions = makeConnectionMetadataQuery<ConnectionInfoCustomOptions | undefined, unknown>(
  undefined,
  (transport, key, enter) =>
    fetchConnectionOptions(transport, key, enter).pipe(
      Effect.flatMap(rows => {
        const row = rows.find(item => item.id === key.connectionId && item.projectId === key.projectId);
        return row ? Effect.succeed(row) : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
      }),
    ),
);

function fetchConnectionOptions(transport: GraphQLTransport['Service'], variables: getUserConnectionsCustomOptions.Variables, enter: () => void) {
  return Effect.gen(function* fetchOptions() {
    const { connections } = yield* client.pipe(
      Effect.flatMap(api => api.getUserConnectionsCustomOptions(variables)),
      Effect.provide(transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
    );

    yield* Effect.try(enter);

    return connections.map((connection): ConnectionInfoCustomOptions => ({
      ...connection,
      configurationType: (connection.configurationType ?? undefined) as DriverConfigurationType | undefined,
      host: connection.host ?? undefined,
      port: connection.port ?? undefined,
      serverName: connection.serverName ?? undefined,
      databaseName: connection.databaseName ?? undefined,
      url: connection.url ?? undefined,
      description: connection.description ?? undefined,
      folder: connection.folder ?? undefined,
    }));
  });
}
