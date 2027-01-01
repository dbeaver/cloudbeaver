/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SqlResultSet } from '@cloudbeaver/core-sdk';

import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { RowSorter } from './Ordering/IDataOrderingHandler.js';

export interface IDatabaseResultSet extends IDatabaseDataResult {
  rowSorter?: RowSorter;
  totalCount: number | null;
  updateRowCount: number;
  projectId: string;
  connectionId: string;
  contextId: string;
  data: SqlResultSet | undefined;
}
