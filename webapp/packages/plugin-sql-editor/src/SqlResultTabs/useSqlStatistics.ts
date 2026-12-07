/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import type { IQueryExecutionStatistics } from './SqlQueryService.js';
import { useScopedSqlQueryService } from './SqlQueryServiceContext.js';

export function useSqlStatistics(tabId: string): IQueryExecutionStatistics | undefined {
  const sqlQueryService = useScopedSqlQueryService();
  const subscribe = useCallback((listener: () => void) => sqlQueryService.subscribeStatistics(tabId, listener), [sqlQueryService, tabId]);
  const getSnapshot = useCallback(() => sqlQueryService.getStatistics(tabId), [sqlQueryService, tabId]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
