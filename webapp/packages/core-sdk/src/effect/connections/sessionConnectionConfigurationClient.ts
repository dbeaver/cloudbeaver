/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import { GraphQLRequestAdmission } from '../transport/GraphQLRequestAdmission.js';
import { sessionGraphQLTransport } from '../transport/sessionGraphQLTransport.js';
import { createConnection } from './operations/createConnection.gql.js';
import { getConnectionDriverProperties } from './operations/getConnectionDriverProperties.gql.js';
import { testConnection } from './operations/testConnection.gql.js';
import { updateConnection } from './operations/updateConnection.gql.js';

const defaultClient = GraphQLClient.make(GraphQLGroup.make(createConnection, updateConnection, testConnection, getConnectionDriverProperties));
const defaultBinding = { client: defaultClient };
const sessionClient = Atom.make(defaultBinding).pipe(Atom.keepAlive);

export function bindConnectionConfigurationClient(client: typeof defaultClient) {
  return Effect.andThen(
    Atom.set(sessionClient, { client }),
    Effect.addFinalizer(() => Atom.set(sessionClient, defaultBinding)),
  );
}

export function requestConnectionConfiguration<A, E>(
  enter: () => void,
  operation: (api: Effect.Success<typeof defaultClient>) => Effect.Effect<A, E>,
) {
  return Effect.gen(function* connectionConfigurationRequest() {
    enter();
    const transport = yield* Atom.get(sessionGraphQLTransport);

    if (!transport) {
      return yield* Effect.fail(new Error('The connection configuration session has no GraphQL transport'));
    }

    const { client } = yield* Atom.get(sessionClient);

    return yield* client.pipe(
      Effect.flatMap(operation),
      Effect.provide(transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
    );
  });
}
