/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { DataSourceIdInput } from '@cloudbeaver/core-sdk';

export interface IAiScopeDialogPayload {
  dataSourceId: DataSourceIdInput;
  conversationId?: string;
  rootId: string;
  selectedIds: string[];
  preview?: ReadonlyMap<string, string>;
  allowedIds?: string[] | null;
  title: string;
}

export interface IAiScopeDialogResult {
  selectedIds: string[];
  preview: Map<string, string>;
}

export const PREVIEW_LIMIT = 3;
