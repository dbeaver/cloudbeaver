/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SqlDataFilterConstraint } from '@cloudbeaver/core-sdk';

import { EOrder } from '../../Order.js';

export const ROW_ORDER_KEY = 'rowOrder';

export interface IStoredOrder {
  name: string;
  position: number;
  order: EOrder;
}

// Older tabs stored ordering and filters in the same SQL constraints.
export function splitStoredConstraints(constraints: SqlDataFilterConstraint[]): { filters: SqlDataFilterConstraint[]; orders: IStoredOrder[] } {
  const filters: SqlDataFilterConstraint[] = [];
  const orders: IStoredOrder[] = [];

  for (const { orderAsc, orderPosition, ...filter } of constraints) {
    if ((orderAsc === undefined && orderPosition === undefined) || filter.operator !== undefined || filter.criteria !== undefined) {
      filters.push(filter);
    }
  }

  const sorted = constraints.filter(item => item.orderAsc !== undefined).sort((a, b) => (a.orderPosition ?? 0) - (b.orderPosition ?? 0));

  for (const { attributeName, attributePosition, orderAsc } of sorted) {
    if (attributeName && attributePosition !== undefined) {
      orders.push({ name: attributeName, position: attributePosition, order: orderAsc ? EOrder.asc : EOrder.desc });
    }
  }

  return { filters, orders };
}
