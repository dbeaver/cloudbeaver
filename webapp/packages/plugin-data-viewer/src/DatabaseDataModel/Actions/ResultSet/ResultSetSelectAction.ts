/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ResultDataFormat, type SqlResultColumn, type SqlResultRowMetaData } from '@cloudbeaver/core-sdk';

import type { IDatabaseResultSet } from '../../IDatabaseResultSet.js';
import type { IResultSetValue } from './ResultSetFormatAction.js';
import { GridSelectAction } from '../Grid/GridSelectAction.js';
import type { IGridDataKey } from '../Grid/IGridDataKey.js';

export class ResultSetSelectAction extends GridSelectAction<
  SqlResultColumn,
  SqlResultRowMetaData,
  IResultSetValue,
  IGridDataKey,
  IDatabaseResultSet
> {
  static override dataFormat = [ResultDataFormat.Resultset];
}
