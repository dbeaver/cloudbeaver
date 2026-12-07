/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { asyncSqlGenerateEntityQuery } from '@cloudbeaver/core-sdk/effect/sql';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class SqlEntityGeneration extends Context.Service<SqlEntityGeneration>()('cloudbeaver/SqlEntityGeneration', {
  make: Effect.gen(function* makeSqlEntityGeneration() {
    const client = yield* GraphQLClient.make(GraphQLGroup.make(asyncSqlGenerateEntityQuery));

    return {
      start: (params: asyncSqlGenerateEntityQuery.Variables) =>
        client.asyncSqlGenerateEntityQuery(params).pipe(Effect.map(result => result.taskInfo)),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
