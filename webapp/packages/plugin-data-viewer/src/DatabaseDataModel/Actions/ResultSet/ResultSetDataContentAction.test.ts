/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, ManagedRuntime } from 'effect';
import { expect, test, vi } from 'vitest';

import { ServerQuotas } from '@cloudbeaver/core-root';
import { GraphQLService, GraphQLTransport, ResultDataFormat } from '@cloudbeaver/core-sdk';

import { DatabaseDataActions } from '../../DatabaseDataActions.js';
import type { IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import type { IDatabaseResultSet } from '../../IDatabaseResultSet.js';
import { ResultActionFactories, resultAction, resultActionLayer } from '../../ResultActionFactory.js';
import { ResultActionScopes } from '../../ResultActionScopes.js';
import { IDatabaseDataCacheAction } from '../IDatabaseDataCacheAction.js';
import { IDatabaseDataFormatAction } from '../IDatabaseDataFormatAction.js';
import { IDatabaseDataResultAction } from '../IDatabaseDataResultAction.js';
import { ResultSetDataContentAction } from './ResultSetDataContentAction.js';

test('reads quotas and stops scheduled quota loads on result disposal without LegacyServices', async () => {
  const load = vi.fn();
  const unsubscribe = vi.fn();
  let invalidate: (() => void) | undefined;
  const quotaLayer = Layer.succeed(ServerQuotas, {
    load: Effect.sync(load),
    getQuota: key => Effect.succeed(key === 'sqlTextPreviewMaxLength' ? 100 : 200),
    onOutdated(handler) {
      invalidate = handler;
      return unsubscribe;
    },
  });

  const relatedActions = resultActionLayer(
    resultAction(IDatabaseDataResultAction, () => ({ dispose: vi.fn() }) as unknown as IDatabaseDataResultAction),
    resultAction(
      IDatabaseDataFormatAction,
      () => ({ dispose: vi.fn(), isText: () => true, isBinary: () => false }) as unknown as IDatabaseDataFormatAction,
    ),
    resultAction(IDatabaseDataCacheAction, () => ({ dispose: vi.fn(), deleteAll: vi.fn() }) as unknown as IDatabaseDataCacheAction),
  );

  const transport = Layer.succeed(GraphQLTransport, new GraphQLService({ gqlEndpoint: 'http://localhost/api/gql' }));
  const contentLayer = ResultSetDataContentAction.layer.pipe(Layer.provide(Layer.merge(quotaLayer, transport)));
  await using runtime = ManagedRuntime.make(Layer.mergeAll(ResultActionScopes.layer, contentLayer, relatedActions));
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

  const onResultsUpdate = { addHandler: vi.fn().mockReturnThis(), addPostHandler: vi.fn(), removeHandler: vi.fn(), removePostHandler: vi.fn() };
  const source = { dataFormat: result.dataFormat, results: [result], onResultsUpdate } as unknown as IDatabaseDataSource;
  const { openSource } = runtime.runSync(ResultActionScopes);
  const actions = new DatabaseDataActions(source, runtime.runSync(ResultActionFactories), runtime, runtime.runSync(openSource));
  actions.updateResults([result]);

  vi.useFakeTimers();

  try {
    const content = actions.get(result, ResultSetDataContentAction);
    expect(content.getLimitInfo({ key: { row: { index: 0, subIndex: 0 }, column: { index: 0 } }, value: '' }).limit).toBe(100);
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledOnce();

    expect(invalidate).toBeDefined();
    invalidate?.();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(2);

    invalidate?.();
    actions.updateResults([]);
    expect(unsubscribe).toHaveBeenCalledOnce();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
