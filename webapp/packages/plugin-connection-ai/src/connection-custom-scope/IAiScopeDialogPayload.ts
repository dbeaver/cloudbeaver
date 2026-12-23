/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import type { DataSourceIdInput } from '@cloudbeaver/core-sdk';

export interface IAiScopeDialogPayload {
  dataSourceId: DataSourceIdInput;
  conversationId?: string;
  nodes?: Map<string, NavNode>;
  rootId: string;
  selectedIds: string[];
  allowedIds?: string[] | null;
  title: string;
}
