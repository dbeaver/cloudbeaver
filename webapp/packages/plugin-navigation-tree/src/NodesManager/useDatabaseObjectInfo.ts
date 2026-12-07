/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useNavigationNodeQuery } from './useNavigationNodeQuery.js';

export function useDatabaseObjectInfo(navNodeId: string): ReturnType<typeof useNavigationNodeQuery> {
  return useNavigationNodeQuery(navNodeId, 'ObjectProperties');
}
