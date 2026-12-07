/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import {
  executionContextCreate,
  executionContextDestroy,
  executionContextList,
  executionContextUpdate,
  type ExecutionContextInfo,
} from '@cloudbeaver/core-sdk/effect/connections';
import {
  asyncSqlCommitTransaction,
  asyncSqlRollbackTransaction,
  asyncSqlSetAutoCommit,
  closeResult,
  getTransactionLog,
} from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

import type { IConnectionExecutionContextInfo } from './ExecutionContextInfo.js';

const client = GraphQLClient.make(
  GraphQLGroup.make(
    executionContextCreate,
    executionContextDestroy,
    executionContextList,
    executionContextUpdate,
    asyncSqlCommitTransaction,
    asyncSqlRollbackTransaction,
    asyncSqlSetAutoCommit,
    getTransactionLog,
    closeResult,
  ),
);

export type ContextClient = Effect.Success<typeof client>;

export function runExecutionContextRequest<A, E>(
  session: EffectSession,
  enter: () => void,
  operation: (api: ContextClient) => Effect.Effect<A, E>,
  kind: 'read' | 'write',
): Promise<A> {
  enter();
  const transport = session.registry.get(sessionGraphQLTransport);

  if (!transport) {
    return Promise.reject(new Error('The execution context session has no GraphQL transport'));
  }

  const request = executionContextRequest(transport, enter, operation);

  return Effect.runPromise(kind === 'read' ? session.run(request) : request);
}

export function executionContextRequest<A, E>(
  transport: GraphQLTransport['Service'],
  enter: () => void,
  operation: (api: ContextClient) => Effect.Effect<A, E>,
): Effect.Effect<A, E> {
  return client.pipe(Effect.flatMap(operation), Effect.provide(transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter }));
}

export function toCompatibleExecutionContext({
  autoCommit,
  defaultCatalog,
  defaultSchema,
  ...context
}: ExecutionContextInfo): IConnectionExecutionContextInfo {
  return { ...context, autoCommit: autoCommit ?? undefined, defaultCatalog: defaultCatalog ?? undefined, defaultSchema: defaultSchema ?? undefined };
}
