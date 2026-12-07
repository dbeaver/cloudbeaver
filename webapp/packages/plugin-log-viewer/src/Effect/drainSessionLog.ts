/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission, type GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { ReadSessionLogGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export function drainSessionLog(transport: GraphQLTransport['Service'], maxEntries: number, enter: () => void) {
  return GraphQLClient.make(ReadSessionLogGraphQLGroup).pipe(
    Effect.flatMap(client => client.readSessionLog({ maxEntries, clearEntries: true })),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
    Effect.provide(transport.protocolLayer),
  );
}
