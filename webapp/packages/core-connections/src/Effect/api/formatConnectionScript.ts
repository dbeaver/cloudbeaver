/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { formatSqlQuery } from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const client = GraphQLClient.make(GraphQLGroup.make(formatSqlQuery));

export function formatConnectionScript(session: EffectSession, input: formatSqlQuery.Variables): Promise<string> {
  const operation = Effect.gen(function* formatScript() {
    const transport = yield* Atom.get(sessionGraphQLTransport);

    if (!transport) {
      return yield* Effect.fail(new Error('The SQL formatter session has no GraphQL transport'));
    }

    return yield* client.pipe(
      Effect.flatMap(api => api.formatSqlQuery(input)),
      Effect.map(result => result.query),
      Effect.provide(transport.protocolLayer),
    );
  }).pipe(
    Effect.provideService(GraphQLRequestAdmission, {
      enter: () => {
        if (!session.active) {
          throw new Error('The SQL formatter session is no longer active');
        }
      },
    }),
  );

  return Effect.runPromise(session.run(operation));
}
