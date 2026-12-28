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
  type EOrder,
  type IDatabaseDataModel,
  type IGridColumnKey,
  type IGridRowKey,
  type Order,
  isResultSetDataSource,
  ResultSetViewAction,
} from '@cloudbeaver/plugin-data-viewer';

import { sortResultSetRows } from './sortResultSetRows.js';

@injectable(() => [ResultSetViewAction])
export class ResultSetOrderAction {
  private readonly orders = observable.map<number, { name: string | undefined; order: EOrder }>();

  constructor(private readonly view: Pick<ResultSetViewAction, 'rowKeys' | 'getRow' | 'getColumn' | 'hasColumn' | 'getColumnName'>) {
    makeObservable(this, {
      active: computed,
      rowKeys: computed,
      setOrder: action,
      clear: action,
    });
  }

  get active(): boolean {
    // A new query can reuse the same grid with different columns.
    for (const [index, { name }] of this.orders) {
      if (!this.view.hasColumn({ index }) || this.view.getColumnName({ index }) !== name) {
        return false;
      }
    }

    return this.orders.size > 0;
  }

  get rowKeys(): IGridRowKey[] {
    const rows = this.view.rowKeys;

    if (!this.active) {
      return rows;
    }

    const orders = Array.from(this.orders, ([index, { order }]) => ({
      index,
      order,
      dataKind: this.view.getColumn({ index })?.dataKind,
    }));

    return sortResultSetRows(rows, orders, key => this.view.getRow(key));
  }

  getOrder(column: IGridColumnKey): Order {
    return this.active ? (this.orders.get(column.index)?.order ?? null) : null;
  }

  setOrder(column: IGridColumnKey, order: Order, multiple: boolean): void {
    if (!multiple || !this.active) {
      this.orders.clear();
    }

    if (order === null) {
      this.orders.delete(column.index);
    } else {
      this.orders.set(column.index, { name: this.view.getColumnName(column), order });
    }
  }

  clear(): void {
    this.orders.clear();
  }
}

export function getResultSetOrder({ source }: IDatabaseDataModel, resultIndex: number): ResultSetOrderAction | undefined {
  if (isResultSetDataSource(source) && source.getResult(resultIndex)?.dataFormat === ResultDataFormat.Resultset) {
    return source.getAction(resultIndex, ResultSetOrderAction);
  }

  return undefined;
}
