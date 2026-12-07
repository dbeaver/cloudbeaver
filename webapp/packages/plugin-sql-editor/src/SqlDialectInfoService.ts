/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { formatConnectionScript, type IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

@injectable(() => [EffectCompatibilityBootstrap, NotificationService])
export class SqlDialectInfoService {
  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly notificationService: NotificationService,
  ) {}

  async formatScript(context: IConnectionExecutionContextInfo, query: string): Promise<string> {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return query;
    }

    try {
      return await formatConnectionScript(session, {
        projectId: context.projectId,
        connectionId: context.connectionId,
        contextId: context.id,
        query,
      });
    } catch (error: any) {
      if (session.active) {
        this.notificationService.logException(error, 'Failed to format script');
      }
    }

    return query;
  }
}
