/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getSqlResultAssociations } from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

const client = GraphQLClient.make(GraphQLGroup.make(getSqlResultAssociations));

export async function readResultSetAssociations(
  session: EffectSession,
  variables: getSqlResultAssociations.Variables,
  isCurrent: () => boolean,
): Promise<getSqlResultAssociations.Result> {
  const enter = () => {
    if (!isCurrent()) {
      throw new Error('The result associations read is no longer admitted');
    }
  };

  enter();
  const transport = session.registry.get(sessionGraphQLTransport);

  if (!transport) {
    throw new Error('The result associations session has no GraphQL transport');
  }

  const read = client.pipe(
    Effect.flatMap(api => api.getSqlResultAssociations(variables)),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
  );

  return await Effect.runPromise(session.run(read));
}
