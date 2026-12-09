/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { AppEffectRuntime } from '@cloudbeaver/core-di';

import type { SqlEditorPermissions } from './SqlEditorPermissions.js';

export class SqlEditorPermissionService {
  constructor(
    private readonly runtime: AppEffectRuntime,
    private readonly permissions: SqlEditorPermissions['Service'],
  ) {}

  isScriptExecutionEnabled(connectionKey: IConnectionInfoParams): boolean {
    return this.runtime.runSync(this.permissions.isScriptExecutionEnabled(connectionKey));
  }
}
