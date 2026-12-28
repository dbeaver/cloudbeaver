/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { ResultDataFormat } from '@cloudbeaver/core-sdk';
import {
  type IDatabaseDataModel,
  type IGridColumnKey,
  type IGridRowKey,
  isResultSetDataSource,
  ResultSetViewAction,
} from '@cloudbeaver/plugin-data-viewer';

import { type SortDirection, sortResultSetRows } from './sortResultSetRows.js';

@injectable(() => [ResultSetViewAction])
export class ResultSetSortAction {
  private readonly directions = observable.map<number, { name: string | undefined; direction: SortDirection }>();

  constructor(private readonly view: Pick<ResultSetViewAction, 'rowKeys' | 'getRow' | 'getColumn' | 'hasColumn' | 'getColumnName'>) {
    makeObservable(this, {
      active: computed,
      sortedRowKeys: computed,
      setDirection: action,
      clear: action,
    });
  }

  get active(): boolean {
    // A new query can reuse the same grid with different columns.
    for (const [index, { name }] of this.directions) {
      if (!this.view.hasColumn({ index }) || this.view.getColumnName({ index }) !== name) {
        return false;
      }
    }

    return this.directions.size > 0;
  }

  get sortedRowKeys(): IGridRowKey[] {
    const rows = this.view.rowKeys;

    if (!this.active) {
      return rows;
    }

    const sortKeys = Array.from(this.directions, ([index, { direction }]) => ({
      index,
      direction,
      dataKind: this.view.getColumn({ index })?.dataKind,
    }));

    return sortResultSetRows(rows, sortKeys, key => this.view.getRow(key));
  }

  getDirection(column: IGridColumnKey): SortDirection | null {
    return this.active ? (this.directions.get(column.index)?.direction ?? null) : null;
  }

  setDirection(column: IGridColumnKey, direction: SortDirection | null, multiple: boolean): void {
    if (!multiple || !this.active) {
      this.directions.clear();
    }

    if (direction === null) {
      this.directions.delete(column.index);
    } else {
      this.directions.set(column.index, { name: this.view.getColumnName(column), direction });
    }
  }

  clear(): void {
    this.directions.clear();
  }
}

export function getResultSetSorting({ source }: IDatabaseDataModel, resultIndex: number): ResultSetSortAction | undefined {
  if (isResultSetDataSource(source) && source.getResult(resultIndex)?.dataFormat === ResultDataFormat.Resultset) {
    return source.getAction(resultIndex, ResultSetSortAction);
  }

  return undefined;
}
