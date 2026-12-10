/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { ConnectionDialectResource, type IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import { NotificationService } from '@cloudbeaver/core-events';

export class SqlDialectInfoService {
  private readonly connectionDialectResource = inject(ConnectionDialectResource);
  private readonly notificationService = inject(NotificationService);

  async formatScript(context: IConnectionExecutionContextInfo, query: string): Promise<string> {
    try {
      return await this.connectionDialectResource.formatScript(context, query);
    } catch (error: any) {
      this.notificationService.logException(error, 'Failed to format script');
    }

    return query;
  }
}
