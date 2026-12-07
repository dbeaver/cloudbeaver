/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ResultDataFormat } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { DatabaseConnection as WireConnection, getUserConnections } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { ConnectionApi } from '../api/ConnectionApi.js';

export function readConnectionInfo(
  session: EffectSession,
  variables: getUserConnections.Variables,
  enter: () => void,
): Promise<DatabaseConnection[]> {
  return Effect.runPromise(
    session.run(
      Effect.gen(function* loadConnectionInfo() {
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The connection info session has no GraphQL transport'));
        }

        const { connections } = yield* Effect.flatMap(ConnectionApi, api => api.getUserConnections(variables)).pipe(
          Effect.provide(ConnectionApi.layer),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );

        return connections.map(toCompatibleConnection);
      }),
    ),
  );
}

export function toCompatibleConnection(connection: WireConnection): DatabaseConnection {
  return {
    ...connection,
    description: connection.description ?? undefined,
    folder: connection.folder ?? undefined,
    nodePath: connection.nodePath ?? undefined,
    features: [...connection.features],
    supportedDataFormats: connection.supportedDataFormats.map(format => format as ResultDataFormat),
  };
}
