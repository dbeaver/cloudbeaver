/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext } from 'react';

import type { SqlQueryService } from './SqlQueryService.js';

export type SqlQueryServiceAccess = Pick<
  SqlQueryService,
  'executeEditorQuery' | 'executeQueries' | 'getStatistics' | 'initDatabaseDataModels' | 'subscribeStatistics'
>;

export const SqlQueryServiceContext = createContext<SqlQueryServiceAccess | undefined>(undefined);

export function useScopedSqlQueryService(): SqlQueryServiceAccess {
  const service = useContext(SqlQueryServiceContext);

  if (!service) {
    throw new Error('SQL query service is not bound');
  }

  return service;
}
