/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Layer, ManagedRuntime } from 'effect';
import { expect, test, vi } from 'vitest';

import { GraphQLService, GraphQLTransport, ResultDataFormat } from '@cloudbeaver/core-sdk';

import { DatabaseDataActions } from '../../DatabaseDataActions.js';
import type { IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import type { IDatabaseResultSet } from '../../IDatabaseResultSet.js';
import { ResultActionFactories } from '../../ResultActionFactory.js';
import { ResultActionScopes } from '../../ResultActionScopes.js';
import { ResultSetReferencesAction } from './ResultSetReferencesAction.js';

test('uses the supplied GraphQL transport for references without LegacyServices', async () => {
  const transport = new GraphQLService({ gqlEndpoint: 'http://localhost/api/gql' });
  const getAssociations = vi.spyOn(transport.sdk, 'getSqlResultAssociations').mockResolvedValue({ associations: [] });
  const transportLayer = Layer.succeed(GraphQLTransport, transport);
  await using runtime = ManagedRuntime.make(
    Layer.merge(ResultActionScopes.layer, ResultSetReferencesAction.layer.pipe(Layer.provide(transportLayer))),
  );

  const { openSource } = runtime.runSync(ResultActionScopes);
  const result: IDatabaseResultSet = {
    id: 'result',
    uniqueResultId: 'result',
    dataFormat: ResultDataFormat.Resultset,
    loadedFully: true,
    count: 0,
    data: undefined,
    totalCount: null,
    updateRowCount: 0,
    projectId: 'project',
    connectionId: 'connection',
    contextId: 'context',
  };

  const onResultsUpdate = {
    addHandler: vi.fn().mockReturnThis(),
    addPostHandler: vi.fn(),
    removeHandler: vi.fn(),
    removePostHandler: vi.fn(),
  };

  const source = { dataFormat: ResultDataFormat.Resultset, results: [result], onResultsUpdate } as unknown as IDatabaseDataSource;
  const actions = new DatabaseDataActions(source, runtime.runSync(ResultActionFactories), runtime, runtime.runSync(openSource));
  actions.updateResults([result]);

  vi.useFakeTimers();

  try {
    actions.get(result, ResultSetReferencesAction);
    await vi.runAllTimersAsync();
    expect(getAssociations).toHaveBeenCalledExactlyOnceWith({
      resultsId: 'result',
      projectId: 'project',
      connectionId: 'connection',
      contextId: 'context',
    });
  } finally {
    vi.useRealTimers();
  }
});
