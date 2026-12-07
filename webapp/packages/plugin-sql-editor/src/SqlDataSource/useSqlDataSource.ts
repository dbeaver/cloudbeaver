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
import { SqlDataSourceService } from './SqlDataSourceService.js';

const unsubscribeEmpty = () => {};

export function useSqlDataSource(editorId: string | undefined): ISqlDataSource | undefined {
  return useObservedSqlDataSource(editorId, useService(SqlDataSourceService));
}

export function useScopedSqlDataSource(editorId: string | undefined): ISqlDataSource | undefined {
  return useObservedSqlDataSource(editorId, useSqlDataSourceOwner());
}

export function useObservedSqlDataSource(editorId: string | undefined, owner: SqlDataSourceAccess): ISqlDataSource | undefined {
  const subscribe = useCallback(
    (listener: () => void) => (editorId === undefined ? unsubscribeEmpty : owner.subscribeDataSource(editorId, listener)),
    [editorId, owner],
  );

  const getSnapshot = useCallback(() => (editorId === undefined ? undefined : owner.getDataSourceSnapshot(editorId)), [editorId, owner]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
