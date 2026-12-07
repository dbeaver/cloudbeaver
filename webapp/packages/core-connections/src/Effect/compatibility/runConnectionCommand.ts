/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import {
  addConnectionsAccess,
  closeConnection,
  createConnectionFromNode,
  deleteConnection,
  deleteConnectionsAccess,
  getConnectionAccess,
  initConnection,
  searchDatabases,
  requestConnectionConfiguration,
} from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AtomRegistry } from 'effect/reactivity';

const client = GraphQLClient.make(
  GraphQLGroup.make(
    initConnection,
    closeConnection,
    deleteConnection,
    createConnectionFromNode,
    addConnectionsAccess,
    deleteConnectionsAccess,
    getConnectionAccess,
    searchDatabases,
  ),
);

type ConnectionCommands = Effect.Success<typeof client>;

export async function runConnectionConfiguration<A, E>(
  session: EffectSession,
  enter: () => void,
  operation: Parameters<typeof requestConnectionConfiguration<A, E>>[1],
): Promise<A> {
  enter();
  return await Effect.runPromise(
    Effect.provideService(requestConnectionConfiguration(enter, operation), AtomRegistry.AtomRegistry, session.registry),
  );
}

export async function readConnectionConfiguration<A, E>(
  session: EffectSession,
  enter: () => void,
  operation: Parameters<typeof requestConnectionConfiguration<A, E>>[1],
): Promise<A> {
  const result = await Effect.runPromise(session.run(requestConnectionConfiguration(enter, operation)));
  enter();

  return result;
}

export async function runConnectionCommand<A, E>(
  session: EffectSession,
  enter: () => void,
  command: (api: ConnectionCommands) => Effect.Effect<A, E>,
): Promise<A> {
  return await Effect.runPromise(connectionRequest(session, enter, command));
}

export async function runConnectionRead<A, E>(
  session: EffectSession,
  enter: () => void,
  read: (api: ConnectionCommands) => Effect.Effect<A, E>,
): Promise<A> {
  const result = await Effect.runPromise(session.run(connectionRequest(session, enter, read)));
  enter();

  return result;
}

function connectionRequest<A, E>(session: EffectSession, enter: () => void, operation: (api: ConnectionCommands) => Effect.Effect<A, E>) {
  enter();
  const transport = session.registry.get(sessionGraphQLTransport);

  if (!transport) {
    throw new Error('The connection command session has no GraphQL transport');
  }

  return client.pipe(Effect.flatMap(operation), Effect.provide(transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter }));
}
