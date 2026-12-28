/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { autorun, runInAction } from 'mobx';
import { expect, test } from 'vitest';

import { SyncExecutor } from '@cloudbeaver/core-executor';
import { ResultDataFormat } from '@cloudbeaver/core-sdk';

import { DatabasePersistedStateStore } from '../../DatabasePersistedStateStore.js';
import type { IDatabaseDataResult } from '../../IDatabaseDataResult.js';
import { DatabaseDataFeature, type IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import { EOrder } from '../../Order.js';
import { GridHistoryAction } from '../Grid/GridHistoryAction.js';
import { ResultSetDataAction } from './ResultSetDataAction.js';
import { ResultSetEditAction } from './ResultSetEditAction.js';
import { ResultSetOrderAction } from './ResultSetOrderAction.js';
import { ResultSetViewAction } from './ResultSetViewAction.js';

function createResult(rows: number[][]): IDatabaseDataResult {
  return {
    id: 'result',
    uniqueResultId: 'result',
    dataFormat: ResultDataFormat.Resultset,
    loadedFully: false,
    count: rows.length,
    data: {
      columns: ['bucket', 'score'].map((name, position) => ({ name, position, dataKind: 'NUMERIC' })),
      rowsWithMetaData: rows.map(data => ({ data, metaData: {} })),
    },
  };
}

function createOrder(rows: number[][], state: Record<string, unknown> = {}) {
  const result = createResult(rows);
  const persistedState = new DatabasePersistedStateStore();
  persistedState.setStore(state);
  const source = {
    results: [result],
    onResultsUpdate: new SyncExecutor<IDatabaseDataResult[]>(),
    persistedState,
    hasFeature: (feature: DatabaseDataFeature) => feature === DatabaseDataFeature.DataEditor,
  } as unknown as IDatabaseDataSource;

  const data = new ResultSetDataAction(source, result);
  const edit = new ResultSetEditAction(source, result, data, new GridHistoryAction(source, result));
  const view = new ResultSetViewAction(source, result, data, edit);
  const order = new ResultSetOrderAction(source, result, view);

  return { order, source };
}

const rows = [
  [2, 7],
  [1, 3],
  [1, 5],
];

test('reapplies all sort keys to the full result on load and clears back to source order', () => {
  const { order, source } = createOrder(rows);
  order.setOrder({ index: 0 }, EOrder.asc, false);
  order.setOrder({ index: 1 }, EOrder.desc, true);

  let indices: number[] = [];
  const dispose = autorun(() => {
    indices = order.rowKeys.map(key => key.index);
  });

  try {
    expect(indices).toEqual([2, 1, 0]);
    runInAction(() => source.onResultsUpdate.execute([createResult([...rows, [1, 8], [2, 9]])]));
    expect(indices).toEqual([3, 2, 1, 4, 0]);
    order.clear();
    expect(indices).toEqual([0, 1, 2, 3, 4]);
  } finally {
    dispose();
  }
});

test('restores the sort priority from tab state and persists a reset', () => {
  const state = {};
  const { order } = createOrder(rows, state);
  order.setOrder({ index: 0 }, EOrder.asc, false);
  order.setOrder({ index: 1 }, EOrder.desc, true);

  const { order: restored } = createOrder(rows, state);
  expect(restored.rowKeys.map(key => key.index)).toEqual([2, 1, 0]);
  restored.clear();
  expect(createOrder(rows, state).order.active).toBe(false);
});
