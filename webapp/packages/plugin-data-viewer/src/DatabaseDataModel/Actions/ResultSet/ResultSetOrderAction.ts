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

import { DatabaseDataAction } from '../../DatabaseDataAction.js';
import { IDatabaseDataResult } from '../../IDatabaseDataResult.js';
import { DatabaseDataFeature, IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import type { IDatabaseResultSet } from '../../IDatabaseResultSet.js';
import { EOrder, type Order } from '../../Order.js';
import type { IGridColumnKey, IGridRowKey } from '../Grid/IGridDataKey.js';
import { ResultSetViewAction } from './ResultSetViewAction.js';
import { type IStoredOrder, ROW_ORDER_KEY } from './resultSetOrderState.js';
import { sortResultSetRows } from './sortResultSetRows.js';

@injectable(() => [IDatabaseDataSource, IDatabaseDataResult, ResultSetViewAction])
export class ResultSetOrderAction extends DatabaseDataAction<unknown, IDatabaseResultSet> {
  static dataFormat = [ResultDataFormat.Resultset];

  private readonly orders = observable.map<number, EOrder>();

  constructor(
    source: IDatabaseDataSource,
    result: IDatabaseDataResult,
    private readonly view: ResultSetViewAction,
  ) {
    super(source as unknown as IDatabaseDataSource<unknown, IDatabaseResultSet>, result as IDatabaseResultSet);

    this.restoreOrder();

    makeObservable(this, {
      active: computed,
      rowKeys: computed,
      setOrder: action,
      clear: action,
    });
  }

  get active(): boolean {
    return this.orders.size > 0;
  }

  get rowKeys(): IGridRowKey[] {
    const rows = this.view.rowKeys;

    if (!this.active) {
      return rows;
    }

    const orders = Array.from(this.orders, ([index, order]) => ({
      index,
      order,
      dataKind: this.view.getColumn({ index })?.dataKind,
    }));

    return sortResultSetRows(rows, orders, key => this.view.getRow(key));
  }

  getOrder(column: IGridColumnKey): Order {
    return this.orders.get(column.index) ?? null;
  }

  setOrder(column: IGridColumnKey, order: Order, multiple: boolean): void {
    if (!multiple) {
      this.orders.clear();
    }

    if (order === null) {
      this.orders.delete(column.index);
    } else {
      this.orders.set(column.index, order);
    }

    this.saveOrder();
  }

  clear(): void {
    this.orders.clear();
    this.saveOrder();
  }

  private restoreOrder(): void {
    if (!this.source.hasFeature(DatabaseDataFeature.DataEditor)) {
      return;
    }

    const stored = this.source.persistedState.get<IStoredOrder[]>(ROW_ORDER_KEY);
    const columns = this.result.data?.columns;

    if (!Array.isArray(stored) || !columns) {
      return;
    }

    for (const item of stored) {
      if (item?.order !== EOrder.asc && item?.order !== EOrder.desc) {
        continue;
      }

      const index = columns.findIndex(column => column.position === item.position && column.name === item.name);

      if (index !== -1) {
        this.orders.set(index, item.order);
      }
    }
  }

  private saveOrder(): void {
    if (!this.source.hasFeature(DatabaseDataFeature.DataEditor)) {
      return;
    }

    const stored: IStoredOrder[] = [];

    for (const [index, order] of this.orders) {
      const column = this.result.data?.columns?.[index];

      if (column?.name) {
        stored.push({ name: column.name, position: column.position, order });
      }
    }

    this.source.persistedState.set(ROW_ORDER_KEY, stored);
  }

  override updateResult(result: IDatabaseResultSet, index: number): void {
    for (const key of this.orders.keys()) {
      const previous = this.result.data?.columns?.[key];
      const next = result.data?.columns?.[key];

      if (!next || previous?.name !== next.name || previous?.position !== next.position) {
        this.clear();
        break;
      }
    }

    super.updateResult(result, index);
  }
}
