/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useEffect, useCallback } from 'react';
import { observer } from 'mobx-react-lite';
import { useSessionNotifications, Button, getComputed, useAutoLoad, IconOrImage, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import {
  ConnectionExecutionContexts,
  createConnectionParam,
  getRealExecutionContextId,
  useDriverCatalogEntry,
  useSuspenseConnectionExactRead,
} from '@cloudbeaver/core-connections';

import { useScopedSqlDataSource } from './SqlDataSource/useSqlDataSource.js';
import { useScopedSqlExecutionContext } from './SqlDataSource/useSqlExecutionContext.js';
import { useScopedSqlEditorService } from './SqlEditor/SqlEditorServiceContext.js';

import type { ISqlEditorTabState } from './ISqlEditorTabState.js';

interface Props {
  state: ISqlEditorTabState;
}

export const SqlEditorConnectionBar = observer<Props>(function SqlEditorConnectionBar({ state }) {
  const translate = useTranslate();

  const dataSource = useScopedSqlDataSource(state.editorId);
  const bound = useScopedSqlExecutionContext(dataSource)?.handle;

  const sqlEditorService = useScopedSqlEditorService();
  const notificationService = useSessionNotifications();
  const executionContext = dataSource?.executionContext;

  const { connection: row, loading } = useSuspenseConnectionExactRead(
    executionContext ? createConnectionParam(executionContext.projectId, executionContext.connectionId) : null,
  );

  const connected = row?.connected ?? false;

  const contexts = useService(ConnectionExecutionContexts);
  const contextId = getRealExecutionContextId(executionContext?.id);
  const context = contexts.loader(() =>
    connected && contextId && executionContext
      ? { contextId, projectId: executionContext.projectId, connectionId: executionContext.connectionId }
      : null,
  );

  useAutoLoad(SqlEditorConnectionBar, context, connected, false, true);

  const contextLoading = getComputed(() => context.isLoading());
  const initializingContext = loading || contextLoading;
  const initExecutionContext = getComputed(
    () =>
      !!executionContext && !bound?.context && context.isLoaded() && row !== undefined && dataSource?.isLoading() === false && !initializingContext,
  );

  const init = useCallback(async () => {
    try {
      await sqlEditorService.initEditorConnection(state);
    } catch (exception: any) {
      notificationService.logException(exception);
    }
  }, [notificationService, sqlEditorService, state]);

  useEffect(() => {
    if (initExecutionContext && connected) {
      init();
    }
  }, [connected, initExecutionContext, init]);

  const { driver } = useDriverCatalogEntry(row?.connected ? null : row?.driverId);

  if (!row || row.connected) {
    return null;
  }

  return (
    <div className="tw:px-2 tw:py-1 tw:border-b theme-border-color-background tw:flex tw:justify-between tw:items-center">
      <div className="tw:flex tw:gap-2 tw:items-center ">
        {driver?.icon && <IconOrImage className="tw:size-4" icon={driver.icon} />}
        <div>{row.name}</div>
      </div>
      <Button loading={initializingContext} size="small" variant="secondary" onClick={init}>
        {translate('ui_reconnect')}
      </Button>
    </div>
  );
});
