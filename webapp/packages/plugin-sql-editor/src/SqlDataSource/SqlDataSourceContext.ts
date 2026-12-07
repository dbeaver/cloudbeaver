/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext } from 'react';

import type { SqlDataSourceService } from './SqlDataSourceService.js';

export type SqlDataSourceAccess = Pick<
  SqlDataSourceService,
  'create' | 'getDataSourceSnapshot' | 'subscribeDataSource' | 'getExecutionContext' | 'subscribeExecutionContext'
>;

export const SqlDataSourceContext = createContext<SqlDataSourceAccess | undefined>(undefined);

export function useSqlDataSourceOwner(): SqlDataSourceAccess {
  const owner = useContext(SqlDataSourceContext);

  if (!owner) {
    throw new Error('SQL datasource owner is not bound');
  }

  return owner;
}
