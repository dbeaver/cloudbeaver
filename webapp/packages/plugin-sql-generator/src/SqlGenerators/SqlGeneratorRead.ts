/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { sqlEntityQueryGenerators, sqlGenerateResultSetQuery } from '@cloudbeaver/core-sdk/effect/sql';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class SqlGeneratorRead extends Context.Service<SqlGeneratorRead>()('cloudbeaver/SqlGeneratorRead', {
  make: Effect.gen(function* makeSqlGeneratorRead() {
    const client = yield* GraphQLClient.make(GraphQLGroup.make(sqlEntityQueryGenerators, sqlGenerateResultSetQuery));

    return {
      list: (nodePathList: readonly string[]) => client.sqlEntityQueryGenerators({ nodePathList }).pipe(Effect.map(result => result.generators)),
      generateFromRows: (params: sqlGenerateResultSetQuery.Variables) =>
        client.sqlGenerateResultSetQuery(params).pipe(Effect.map(result => result.sqlGenerateResultSetQuery)),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
