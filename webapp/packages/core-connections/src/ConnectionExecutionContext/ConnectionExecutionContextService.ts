/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { TaskScheduler } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionExecutionContext } from './ConnectionExecutionContext.js';
import { ConnectionExecutionContexts } from './ConnectionExecutionContexts.js';

@injectable(() => [ConnectionExecutionContexts, AsyncTaskInfoService])
export class ConnectionExecutionContextService {
  private readonly contexts = new WeakMap<object, ConnectionExecutionContext>();
  private readonly schedulers = new WeakMap<EffectSession, TaskScheduler<object>>();

  constructor(
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
  ) {}

  get(contextId: string, session = this.connectionExecutionContexts.current): ConnectionExecutionContext | undefined {
    if (!session?.active) {
      return undefined;
    }

    const identity = this.connectionExecutionContexts.identity(contextId, session);

    if (!identity) {
      return undefined;
    }

    let context = this.contexts.get(identity);

    if (!context) {
      let scheduler = this.schedulers.get(session);

      if (!scheduler) {
        scheduler = new TaskScheduler((a, b) => a === b);
        this.schedulers.set(session, scheduler);
      }

      context = new ConnectionExecutionContext(contextId, identity, session, scheduler, this.connectionExecutionContexts, this.asyncTaskInfoService);

      this.contexts.set(identity, context);
    }

    return context;
  }

  async load(): Promise<void> {
    await this.connectionExecutionContexts.load();
  }

  async create(
    connectionKey: IConnectionInfoParams,
    defaultCatalog?: string,
    defaultSchema?: string,
    session = this.connectionExecutionContexts.current,
  ): Promise<ConnectionExecutionContext> {
    if (!session?.active) {
      throw new Error('The execution context session is no longer active');
    }

    const receipt = await this.connectionExecutionContexts.create(connectionKey, defaultCatalog, defaultSchema, session);
    const context = this.get(receipt.id, session);

    if (!context) {
      throw new Error('The acknowledged execution context is no longer admitted');
    }

    return context;
  }
}
