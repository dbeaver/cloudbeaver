/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IObjectPropertyInfo, ObjectPropertyLength, SecretInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { getPublicConnectionSecrets, getUserConnectionsOriginDetails } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

import { makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

const client = GraphQLClient.make(GraphQLGroup.make(getUserConnectionsOriginDetails, getPublicConnectionSecrets));

export const connectionOriginDetails = makeConnectionMetadataQuery<ReadonlyArray<IObjectPropertyInfo>, unknown>([], (transport, key, enter) =>
  client.pipe(
    Effect.flatMap(api => api.getUserConnectionsOriginDetails(key)),
    Effect.flatMap(({ connections }) => {
      const connection = connections.find(candidate => candidate.id === key.connectionId && candidate.projectId === key.projectId);

      return connection
        ? Effect.succeed(
            (connection.origin.details ?? []).map((property): IObjectPropertyInfo => ({
              ...property,
              length: property.length as ObjectPropertyLength,
              features: [...property.features],
              validValues: property.validValues && [...property.validValues],
            })),
          )
        : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
    }),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  ),
);

export type PublicSecretInfo = SecretInfo;

export const connectionPublicSecrets = makeConnectionMetadataQuery<ReadonlyArray<PublicSecretInfo>, unknown>([], (transport, key, enter) =>
  client.pipe(
    Effect.flatMap(api => api.getPublicConnectionSecrets(key)),
    Effect.flatMap(({ connections }) => {
      const connection = connections.find(candidate => candidate.id === key.connectionId && candidate.projectId === key.projectId);

      return connection ? Effect.succeed(connection.sharedSecrets) : Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
    }),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  ),
);
