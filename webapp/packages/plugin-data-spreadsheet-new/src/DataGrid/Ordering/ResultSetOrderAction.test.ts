/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { autorun, observable, runInAction } from 'mobx';
import { expect, test } from 'vitest';

import { EOrder } from '@cloudbeaver/plugin-data-viewer';

import { ResultSetOrderAction } from './ResultSetOrderAction.js';

function createGrid() {
  const rows = observable.array([
    [2, 7],
    [1, 3],
    [1, 5],
  ]);

  const columns = observable.array(['group', 'score']);

  const sorting = new ResultSetOrderAction({
    get rowKeys() {
      return rows.map((_, index) => ({ index, subIndex: 0 }));
    },
    getRow: key => rows[key.index]!,
    getColumn: () => undefined,
    hasColumn: key => key.index < columns.length,
    getColumnName: key => columns[key.index],
  });

  return { sorting, rows, columns };
}

test('reapplies both sort keys to all loaded rows and clears back to the original positions', () => {
  const { sorting, rows } = createGrid();
  sorting.setOrder({ index: 0 }, EOrder.asc, false);
  sorting.setOrder({ index: 1 }, EOrder.desc, true);

  let indices: number[] = [];
  const dispose = autorun(() => {
    indices = sorting.rowKeys.map(key => key.index);
  });

  try {
    expect(indices).toEqual([2, 1, 0]);
    runInAction(() => rows.push([1, 8], [2, 9]));
    expect(indices).toEqual([3, 2, 1, 4, 0]);
    sorting.clear();
    expect(indices).toEqual([0, 1, 2, 3, 4]);
  } finally {
    dispose();
  }
});

test('switches between ascending, descending and the original rows without mutating the data', () => {
  const { sorting, rows } = createGrid();
  const column = { index: 1 };
  const indices = () => sorting.rowKeys.map(key => key.index);

  sorting.setOrder(column, EOrder.asc, false);
  expect(indices()).toEqual([1, 2, 0]);
  sorting.setOrder(column, EOrder.desc, false);
  expect(indices()).toEqual([0, 2, 1]);
  expect(rows.slice()).toEqual([
    [2, 7],
    [1, 3],
    [1, 5],
  ]);

  sorting.setOrder(column, null, false);
  expect(sorting.getOrder(column)).toBeNull();
  expect(indices()).toEqual([0, 1, 2]);
});

test('ignores a sort key when a new query replaces its column', () => {
  const { sorting, columns } = createGrid();
  const column = { index: 1 };
  sorting.setOrder(column, EOrder.asc, false);
  runInAction(() => columns.replace(['group', 'price']));

  expect(sorting.getOrder(column)).toBeNull();
  expect(sorting.rowKeys.map(key => key.index)).toEqual([0, 1, 2]);
});
