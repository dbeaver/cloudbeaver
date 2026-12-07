/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import { useService } from '@cloudbeaver/core-di';

import type { ISqlDataSource } from './ISqlDataSource.js';
import { type SqlDataSourceAccess, useSqlDataSourceOwner } from './SqlDataSourceContext.js';
import { type ISqlDataSourceExecutionContext, SqlDataSourceService } from './SqlDataSourceService.js';

const unsubscribeEmpty = () => {};

export function useSqlExecutionContext(dataSource: ISqlDataSource | undefined): ISqlDataSourceExecutionContext | undefined {
  return useObservedSqlExecutionContext(dataSource, useService(SqlDataSourceService));
}

export function useScopedSqlExecutionContext(dataSource: ISqlDataSource | undefined): ISqlDataSourceExecutionContext | undefined {
  return useObservedSqlExecutionContext(dataSource, useSqlDataSourceOwner());
}

export function useObservedSqlExecutionContext(
  dataSource: ISqlDataSource | undefined,
  owner: SqlDataSourceAccess,
): ISqlDataSourceExecutionContext | undefined {
  const subscribe = useCallback(
    (listener: () => void) => (dataSource ? owner.subscribeExecutionContext(dataSource, listener) : unsubscribeEmpty),
    [dataSource, owner],
  );

  const getSnapshot = useCallback(() => owner.getExecutionContext(dataSource), [dataSource, owner]);

  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return getSnapshot();
}
