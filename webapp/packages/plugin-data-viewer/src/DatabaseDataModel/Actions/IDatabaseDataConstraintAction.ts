/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SqlDataFilterConstraint } from '@cloudbeaver/core-sdk';

import type { IDatabaseDataAction } from '../IDatabaseDataAction.js';
import type { IDatabaseDataResult } from '../IDatabaseDataResult.js';
import type { Order } from '../Order.js';
import { createService } from '@cloudbeaver/core-di';

export interface IDatabaseDataConstraintAction<TResult extends IDatabaseDataResult = IDatabaseDataResult> extends IDatabaseDataAction<any, TResult> {
  readonly filterConstraints: SqlDataFilterConstraint[];
  readonly orderConstraints: SqlDataFilterConstraint[];
  readonly supported: boolean;
  applyColumnOrder: (attributePosition: number, order: Order, multiple: boolean) => Promise<void>;
  resetColumnOrders: () => Promise<void>;
  resetDataConstraints: () => Promise<void>;
  setFilter: (attributePosition: number, operator: string, value?: any) => void;
  deleteAll: () => void;
  deleteFilter: (attributePosition: number) => void;
  deleteFilters: () => void;
  deleteDataFilters: () => void;
  get: (attributePosition: number) => SqlDataFilterConstraint | undefined;
  getOrder: (attributePosition: number) => Order;
}

export const IDatabaseDataConstraintAction = createService<IDatabaseDataConstraintAction>('IDatabaseDataConstraintAction');
