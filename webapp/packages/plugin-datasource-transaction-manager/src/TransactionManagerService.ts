/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import { ConnectionSchemaManagerService } from '@cloudbeaver/plugin-datasource-context-switch';

export class TransactionManagerService {
  private readonly connectionSchemaManagerService = inject(ConnectionSchemaManagerService);
  private readonly connectionExecutionContextService = inject(ConnectionExecutionContextService);

  getActiveContextTransaction() {
    const context = this.connectionSchemaManagerService.activeExecutionContext;

    if (!context) {
      return;
    }

    return this.connectionExecutionContextService.get(context.id);
  }
}
