/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may not use this file except in compliance with the License.
 */
import { toLegacyAsyncTaskInfo } from '@cloudbeaver/core-root/AsyncTask/toLegacyAsyncTaskInfo.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { asyncSqlRowDataCount, getSqlRowDataCountResult } from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

const client = GraphQLClient.make(GraphQLGroup.make(asyncSqlRowDataCount, getSqlRowDataCountResult));

export function captureRowCountTransport(session: EffectSession) {
  const transport = session.active ? session.registry.get(sessionGraphQLTransport) : null;

  if (!transport) {
    throw new Error('The row-count session has no GraphQL transport');
  }

  const isCurrent = () => session.active && session.registry.get(sessionGraphQLTransport) === transport;
  const admission = (current: () => boolean) => ({
    enter: () => {
      if (!isCurrent() || !current()) {
        throw new Error('The row-count request is no longer admitted');
      }
    },
  });

  return {
    isCurrent,
    start: (variables: asyncSqlRowDataCount.Variables, current: () => boolean) =>
      Effect.runPromise(
        client.pipe(
          Effect.flatMap(api => api.asyncSqlRowDataCount(variables)),
          Effect.map(({ taskInfo }) => toLegacyAsyncTaskInfo(taskInfo)),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, admission(current)),
        ),
      ),
    read: (taskId: string, contextCurrent: () => boolean) =>
      Effect.runPromise(
        session.run(
          client.pipe(
            Effect.flatMap(api => api.getSqlRowDataCountResult({ taskId })),
            Effect.map(({ count }) => count),
            Effect.provide(transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, admission(contextCurrent)),
          ),
        ),
      ),
  };
}
