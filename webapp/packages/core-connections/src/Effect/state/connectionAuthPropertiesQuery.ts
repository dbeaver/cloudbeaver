/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConditionType, DatabaseConnectionAuthPropertiesFragment, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { GetUserConnectionsAuthPropertiesGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

const client = GraphQLClient.make(GetUserConnectionsAuthPropertiesGraphQLGroup);

export type ConnectionInfoAuthProperties = DatabaseConnectionAuthPropertiesFragment;

export const connectionAuthPropertiesQuery = makeConnectionMetadataQuery<ConnectionInfoAuthProperties | undefined, unknown>(
  undefined,
  (transport, key, enter) =>
    client.pipe(
      Effect.flatMap(api => api.getUserConnectionsAuthProperties(key)),
      Effect.flatMap(({ connections }) => {
        const connection = connections.find(item => item.id === key.connectionId && item.projectId === key.projectId);

        if (!connection) {
          return Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
        }

        return Effect.succeed({
          ...connection,
          authModel: connection.authModel ?? undefined,
          requiredAuth: connection.requiredAuth ?? undefined,
          authProperties: connection.authProperties.map(property => ({
            ...property,
            id: property.id ?? undefined,
            displayName: property.displayName ?? undefined,
            description: property.description ?? undefined,
            category: property.category ?? undefined,
            dataType: property.dataType ?? undefined,
            length: property.length as ObjectPropertyLength,
            features: [...property.features],
            validValues: property.validValues ? [...property.validValues] : undefined,
            conditions: property.conditions?.map(({ expression, conditionType }) => ({ expression, conditionType: conditionType as ConditionType })),
          })),
        });
      }),
      Effect.provide(transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
    ),
);
