/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DatabaseConnectionNetworkHandlersFragment, NetworkHandlerAuthType } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { GetUserConnectionsNetworkHandlersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import { makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

export type ConnectionNetworkHandler = DatabaseConnectionNetworkHandlersFragment['networkHandlersConfig'][number];

const client = GraphQLClient.make(GetUserConnectionsNetworkHandlersGraphQLGroup);

export const connectionNetworkHandlers = makeConnectionMetadataQuery<ReadonlyArray<ConnectionNetworkHandler>, unknown>([], (transport, key, enter) =>
  client.pipe(
    Effect.flatMap(api => api.getUserConnectionsNetworkHandlers(key)),
    Effect.flatMap(({ connections }) => {
      const connection = connections.find(candidate => candidate.id === key.connectionId && candidate.projectId === key.projectId);

      if (!connection) {
        return Effect.fail(new Error(`Connection is not found (${key.connectionId})`));
      }

      return Effect.succeed(
        connection.networkHandlersConfig.map((handler): ConnectionNetworkHandler => ({
          ...handler,
          authType: handler.authType as NetworkHandlerAuthType,
          userName: handler.userName ?? undefined,
          password: handler.password ?? undefined,
          key: handler.key ?? undefined,
        })),
      );
    }),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  ),
);
