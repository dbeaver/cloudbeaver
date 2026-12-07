/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ConnectionExecutionContexts, createConnectionParam, type ExecutionContextSubscription } from '@cloudbeaver/core-connections';
import type { SqlDataSourceService } from '@cloudbeaver/plugin-sql-editor';

export function subscribeSqlExecutionContext(
  sources: Pick<SqlDataSourceService, 'getDataSourceSnapshot' | 'subscribeDataSource'>,
  contexts: Pick<ConnectionExecutionContexts, 'current' | 'subscribeInventory'>,
  editorId: string,
): ExecutionContextSubscription {
  return (session, listener) => {
    let active = true;
    let releaseSource: (() => void) | undefined;
    const isCurrent = () => active && contexts.current === session;

    const watchSource = () => {
      const source = sources.getDataSourceSnapshot(editorId);

      if (!source || !isCurrent()) {
        return;
      }

      const isInstalled = () => isCurrent() && sources.getDataSourceSnapshot(editorId) === source;
      let releasePresence: (() => void) | undefined;
      const watchPresence = () => {
        releasePresence?.();
        const selected = source.executionContextSelection;

        releasePresence =
          selected &&
          source.subscribeExecutionContextPresence?.(session, createConnectionParam(selected.projectId, selected.connectionId), () => {
            if (isInstalled() && source.executionContextSelection === selected) {
              listener();
            }
          });
      };

      watchPresence();
      const releaseSelection = source.subscribeExecutionContext?.(() => {
        if (isInstalled()) {
          watchPresence();
          listener();
        }
      });

      return () => {
        releaseSelection?.();
        releasePresence?.();
      };
    };

    releaseSource = watchSource();
    const releaseSources = sources.subscribeDataSource(editorId, () => {
      if (isCurrent()) {
        releaseSource?.();
        releaseSource = watchSource();
        listener();
      }
    });

    const releaseInventory = contexts.subscribeInventory(session, listener);

    return () => {
      active = false;
      releaseInventory();
      releaseSources();
      releaseSource?.();
    };
  };
}
