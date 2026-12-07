/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getUserConnectionsProperties, getUserConnectionsProviderProperties } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';

const client = GraphQLClient.make(GraphQLGroup.make(getUserConnectionsProperties, getUserConnectionsProviderProperties));

export function readStoredConnectionProperties(
  kind: 'driver' | 'provider',
  session: EffectSession,
  key: IConnectionInfoParams,
  enter: () => void,
): Promise<Record<string, unknown> | undefined> {
  return Effect.runPromise(
    session.run(
      Effect.gen(function* loadStoredProperties() {
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The connection settings session has no GraphQL transport'));
        }

        const select = <A extends { id: string; projectId: string }>(connections: readonly A[]) =>
          connections.find(candidate => candidate.projectId === key.projectId && candidate.id === key.connectionId);

        const match = yield* client.pipe(
          Effect.flatMap(api =>
            kind === 'driver'
              ? api.getUserConnectionsProperties(key).pipe(
                  Effect.map(({ connections }) => {
                    const connection = select(connections);

                    return connection && { properties: connection.properties };
                  }),
                )
              : api.getUserConnectionsProviderProperties(key).pipe(
                  Effect.map(({ connections }) => {
                    const connection = select(connections);

                    return connection && { properties: connection.providerProperties };
                  }),
                ),
          ),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );

        yield* Effect.try(enter);

        if (!match) {
          return yield* Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
        }

        const { properties } = match;

        if (properties == null) {
          return undefined;
        }

        if (typeof properties !== 'object' || Array.isArray(properties)) {
          return yield* Effect.fail(new Error('Stored connection properties must be an object'));
        }

        return structuredClone(properties) as Record<string, unknown>;
      }),
    ),
  );
}
