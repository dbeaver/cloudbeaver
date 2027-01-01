/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SqlDataFilterConstraint } from '@cloudbeaver/core-sdk';

export function isOrderConstraint(constraint: SqlDataFilterConstraint): boolean {
  return constraint.orderAsc !== undefined;
}

export function isFilterConstraint(constraint: SqlDataFilterConstraint): boolean {
  return constraint.operator !== undefined;
}

export function deleteOrderFromConstraint(constraint: SqlDataFilterConstraint): SqlDataFilterConstraint {
  delete constraint.orderAsc;
  delete constraint.orderPosition;

  return constraint;
}

export function withoutOrdering(constraints: SqlDataFilterConstraint[]): SqlDataFilterConstraint[] {
  return constraints.flatMap(constraint => {
    if (!isOrderConstraint(constraint)) {
      return [constraint];
    }

    return isFilterConstraint(constraint) ? [deleteOrderFromConstraint({ ...constraint })] : [];
  });
}

// Replace just the order. Applied filters may differ from the current draft.
export function withOrdering(target: SqlDataFilterConstraint[], orders: SqlDataFilterConstraint[]): SqlDataFilterConstraint[] {
  const constraints = withoutOrdering(target).map(constraint => ({ ...constraint }));

  for (const { attributeName, attributePosition, orderAsc, orderPosition } of orders.filter(isOrderConstraint)) {
    const filter = constraints.find(item => item.attributePosition === attributePosition);

    if (filter) {
      filter.orderAsc = orderAsc;
      filter.orderPosition = orderPosition;
    } else {
      constraints.push({ attributeName, attributePosition, orderAsc, orderPosition });
    }
  }

  return constraints;
}
