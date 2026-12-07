/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DatabaseConnectionOriginFragment } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, type GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type getUserConnectionsOrigin, GetUserConnectionsOriginGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import { makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

export type ConnectionInfoOrigin = DatabaseConnectionOriginFragment;

const client = GraphQLClient.make(GetUserConnectionsOriginGraphQLGroup);

export function readConnectionOrigins(
  transport: GraphQLTransport['Service'],
  variables: getUserConnectionsOrigin.Variables,
  enter: () => void,
): Effect.Effect<ConnectionInfoOrigin[], unknown> {
  return client.pipe(
    Effect.flatMap(api => api.getUserConnectionsOrigin(variables)),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
    Effect.map(({ connections }) =>
      connections.map(({ id, projectId, origin }) => ({
        id,
        projectId,
        origin: { ...origin, subType: origin.subType ?? undefined, icon: origin.icon ?? undefined },
      })),
    ),
  );
}

export const connectionOriginQuery = makeConnectionMetadataQuery<ConnectionInfoOrigin | undefined, unknown>(undefined, (transport, key, enter) =>
  readConnectionOrigins(transport, key, enter).pipe(
    Effect.flatMap(choices => {
      const origin = choices.find(({ id, projectId }) => id === key.connectionId && projectId === key.projectId);

      return origin ? Effect.succeed(origin) : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
    }),
  ),
);
