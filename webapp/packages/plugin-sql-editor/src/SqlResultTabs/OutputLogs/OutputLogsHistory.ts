/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionExecutionContexts } from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerEventId } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import type { ISqlDataSourceExecutionContext } from '../../SqlDataSource/SqlDataSourceService.js';
import { OutputLogsEventHandler } from './OutputLogsEventHandler.js';
import { SessionOutputLogs } from './SessionOutputLogs.js';

@injectable(() => [EffectCompatibilityBootstrap, ConnectionExecutionContexts, OutputLogsEventHandler])
export class OutputLogsHistory extends Bootstrap {
  private readonly sessions = new WeakMap<EffectSession, SessionOutputLogs>();
  private release?: () => void;
  private disposed = false;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly contexts: ConnectionExecutionContexts,
    private readonly events: OutputLogsEventHandler,
  ) {
    super();
  }

  override register(): void {
    const application = this.runtime.application;

    this.release ??= retainSessionTopic(application, isCurrent => {
      const session = application.current;
      const logs = this.forSession(session);

      if (!session || !logs || !isCurrent()) {
        return () => {};
      }

      const remove = (ids: readonly string[]) => {
        if (isCurrent()) {
          logs.clearContexts(ids);
        }
      };

      this.contexts.onRemoved.addHandler(remove);
      const stop = this.events.onEvent(ServerEventId.CbDatabaseOutputLogUpdated, event => {
        if (isCurrent() && this.contexts.get(event.contextId, session)) {
          logs.append(event);
        }
      });

      const retire = () => {
        stop();
        this.contexts.onRemoved.removeHandler(remove);
        logs.retire();
      };

      try {
        const release = this.events.acquireDemand();
        return () => {
          retire();
          release();
        };
      } catch (error) {
        retire();
        throw error;
      }
    });
  }

  forSession(session: EffectSession | null | undefined): SessionOutputLogs | undefined {
    if (!session || !this.isCurrent(session)) {
      return undefined;
    }

    let logs = this.sessions.get(session);

    if (!logs) {
      logs = new SessionOutputLogs(() => this.isCurrent(session));
      this.sessions.set(session, logs);
    }

    return logs;
  }

  clear(context: ISqlDataSourceExecutionContext): void {
    const { session } = context;

    if (session && this.isContextCurrent(context, session)) {
      this.sessions.get(session)?.clearContexts([context.id]);
    }
  }

  isContextCurrent(
    context: ISqlDataSourceExecutionContext,
    session: EffectSession | null | undefined = this.runtime.applicationIfInitialized?.current,
  ): boolean {
    return !!session && context.session === session && this.isCurrent(session) && !!context.handle?.context;
  }

  protected override dispose(): void {
    this.disposed = true;
    this.release?.();
  }

  private isCurrent(session: EffectSession): boolean {
    return !this.disposed && session.active && this.runtime.applicationIfInitialized?.current === session;
  }
}
