/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { ResultSetApi } from '@dbeaver/result-set-api';

import { DataValueComparatorService } from './DataValueComparatorService.js';
import type { IDataOrderingHandler, IOrderingContext, IOrderingRequestContext, RowSorter } from './IDataOrderingHandler.js';
import { isOrderConstraint, withoutOrdering } from './orderConstraints.js';

@injectable(() => [DataValueComparatorService])
export class ClientOrderingHandler implements IDataOrderingHandler {
  readonly strategy = 'client';

  constructor(private readonly dataValueComparatorService: DataValueComparatorService) {}

  apply({ result, change }: IOrderingContext): Promise<void> {
    runInAction(() => {
      change();
      result.rowSorter = this.sort;
    });

    return Promise.resolve();
  }

  prepareRequest({ options, onResult }: IOrderingRequestContext): void {
    if (!options.constraints.some(isOrderConstraint)) {
      return;
    }

    options.constraints = withoutOrdering(options.constraints);
    onResult(result => {
      result.rowSorter = this.sort;
    });
  }

  private readonly sort: RowSorter = ({ keys, columns, orders, getRow }) => {
    if (!orders.length || keys.length < 2) {
      return keys;
    }

    const rules = orders
      .slice()
      .sort((a, b) => (a.orderPosition ?? 0) - (b.orderPosition ?? 0))
      .flatMap(order => {
        const index = columns.findIndex(column => column.position === order.attributePosition);
        const column = columns[index];

        if (!column) {
          return [];
        }

        const type = ResultSetApi.getColumnDataType(column);

        return [{ index, direction: order.orderAsc ? 1 : -1, compare: this.dataValueComparatorService.getComparator(type) }];
      });

    const rows = keys.map(key => ({ key, values: getRow(key) }));

    rows.sort((a, b) => {
      for (const { index, direction, compare } of rules) {
        const result = compare(a.values[index], b.values[index]);

        if (result !== 0) {
          return direction * result;
        }
      }

      return 0;
    });

    return rows.map(row => row.key);
  };
}
