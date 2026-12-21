/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { getUserConnectionsProperties, getUserConnectionsProviderProperties } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

const client = GraphQLClient.make(GraphQLGroup.make(getUserConnectionsProperties, getUserConnectionsProviderProperties));

type StoredProperties = Record<string, unknown> | undefined;

function properties(value: unknown): Effect.Effect<StoredProperties, Error> {
  if (value == null) {
    return Effect.succeed(undefined);
  }

  return typeof value === 'object' && !Array.isArray(value)
    ? Effect.succeed(value as Record<string, unknown>)
    : Effect.fail(new Error('Stored connection properties must be an object'));
}

export const connectionDriverProperties = makeConnectionMetadataQuery<StoredProperties, unknown>(undefined, (transport, key, enter) =>
  client.pipe(
    Effect.flatMap(api => api.getUserConnectionsProperties(key)),
    Effect.flatMap(({ connections }) => {
      const row = connections.find(item => item.id === key.connectionId && item.projectId === key.projectId);
      return row ? properties(row.properties) : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
    }),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  ),
);

export const connectionProviderProperties = makeConnectionMetadataQuery<StoredProperties, unknown>(undefined, (transport, key, enter) =>
  client.pipe(
    Effect.flatMap(api => api.getUserConnectionsProviderProperties(key)),
    Effect.flatMap(({ connections }) => {
      const row = connections.find(item => item.id === key.connectionId && item.projectId === key.projectId);
      return row ? properties(row.providerProperties) : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
    }),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  ),
);
