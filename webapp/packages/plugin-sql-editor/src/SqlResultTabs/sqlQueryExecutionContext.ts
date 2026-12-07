/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionExecutionContexts, IConnectionExecutionContext, IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';

import type { ISqlDataSource } from '../SqlDataSource/ISqlDataSource.js';
import type { ISqlDataSourceExecutionContext } from '../SqlDataSource/SqlDataSourceService.js';

export interface ISqlEditorConnectionSelection {
  readonly dataSource: ISqlDataSource;
  readonly info: IConnectionExecutionContextInfo;
  readonly session: NonNullable<ConnectionExecutionContexts['current']>;
  readonly binding: ISqlDataSourceExecutionContext | undefined;
  readonly isCurrentIntent: () => boolean;
  readonly isCurrent: () => boolean;
}

export function sqlQueryExecutionContext(): {
  readonly selection?: ISqlEditorConnectionSelection | null;
  handle?: IConnectionExecutionContext;
  isCurrent?: () => boolean;
} {
  return {};
}
