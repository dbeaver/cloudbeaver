/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createService } from '@cloudbeaver/core-di';
import type { SqlDataFilterConstraint, SqlResultColumn } from '@cloudbeaver/core-sdk';

import type { IGridRowKey } from '../Actions/Grid/IGridDataKey.js';
import type { IResultSetValue } from '../Actions/ResultSet/ResultSetFormatAction.js';
import type { IDatabaseDataOptions } from '../IDatabaseDataOptions.js';
import type { IDatabaseDataSource } from '../IDatabaseDataSource.js';
import type { IDatabaseResultSet } from '../IDatabaseResultSet.js';

export interface IRowOrderingContext {
  keys: IGridRowKey[];
  columns: SqlResultColumn[];
  orders: SqlDataFilterConstraint[];
  getRow: (key: IGridRowKey) => IResultSetValue[];
}

export type RowSorter = (context: IRowOrderingContext) => IGridRowKey[];

type OrderingSource = IDatabaseDataSource<IDatabaseDataOptions>;
type OrderingResult = Pick<IDatabaseResultSet, 'rowSorter' | 'loadedFully'>;
export type OrderingStrategy = 'client' | 'server';

export interface IOrderingContext {
  readonly source: Pick<OrderingSource, 'requestData' | 'options' | 'prevOptions' | 'results' | 'count'>;
  readonly result: OrderingResult;
  change(): void;
}

export interface IOrderingRequestContext {
  readonly source: Pick<OrderingSource, 'results' | 'count'>;
  /** Changes affect only this request's copy of the constraints. */
  readonly options: Pick<IDatabaseDataOptions, 'constraints'>;
  onResult(callback: (result: OrderingResult) => void): void;
}

export interface IDataOrderingHandler {
  readonly strategy: OrderingStrategy;
  apply(context: IOrderingContext): Promise<void>;
  prepareRequest?(context: IOrderingRequestContext): void;
}

export const IDataOrderingHandler = createService<IDataOrderingHandler>('IDataOrderingHandler');
