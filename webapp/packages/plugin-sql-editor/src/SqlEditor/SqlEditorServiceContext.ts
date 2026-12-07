/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext } from 'react';

import type { SqlEditorService } from '../SqlEditorService.js';

export type SqlEditorServiceAccess = Pick<
  SqlEditorService,
  'destroyContext' | 'getAutocomplete' | 'getState' | 'initEditorConnection' | 'insertTableAlias' | 'setConnection' | 'updateActiveQuery'
>;

export const SqlEditorServiceContext = createContext<SqlEditorServiceAccess | undefined>(undefined);

export function useScopedSqlEditorService(): SqlEditorServiceAccess {
  const service = useContext(SqlEditorServiceContext);

  if (!service) {
    throw new Error('SQL editor service is not bound');
  }

  return service;
}
