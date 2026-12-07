/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionExecutionContextService, ConnectionInfoResource } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { AsyncTaskInfoEventHandler, AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import {
  DataViewerDataChangeConfirmationService,
  DataViewerService,
  DataViewerSettingsService,
  ResultSetActionComposition,
  TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import { type IDataQueryOptions, QueryDataSource } from '../QueryDataSource.js';
import { SqlDataSourceService } from '../SqlDataSource/SqlDataSourceService.js';
import { SqlEditorPermissionService } from '../SqlEditorPermissionService.js';
import { SqlQueryResultService } from './SqlQueryResultService.js';
import { SqlQueryService } from './SqlQueryService.js';

export function resolveSqlQueryService(provider: IServiceProvider): SqlQueryService {
  const tableViewerStorageService = provider.getService(TableViewerStorageService);
  const graphQLService = provider.getService(GraphQLService);
  const notificationService = provider.getService(NotificationService);
  const connectionInfoResource = provider.getService(ConnectionInfoResource);
  const connectionExecutionContextService = provider.getService(ConnectionExecutionContextService);
  const sqlQueryResultService = provider.getService(SqlQueryResultService);
  const asyncTaskInfoService = provider.getService(AsyncTaskInfoService);
  const dataViewerDataChangeConfirmationService = provider.getService(DataViewerDataChangeConfirmationService);
  const dataViewerService = provider.getService(DataViewerService);
  const sqlDataSourceService = provider.getService(SqlDataSourceService);
  const dataViewerSettingsService = provider.getService(DataViewerSettingsService);
  const commonDialogService = provider.getService(CommonDialogService);
  const asyncTaskInfoEventHandler = provider.getService(AsyncTaskInfoEventHandler);
  const sqlEditorPermissionService = provider.getService(SqlEditorPermissionService);
  const createActions = provider.getService(ResultSetActionComposition).forOptions<IDataQueryOptions>();

  return new SqlQueryService(
    () => new QueryDataSource(provider, commonDialogService, asyncTaskInfoEventHandler, graphQLService, asyncTaskInfoService, createActions),
    tableViewerStorageService,
    notificationService,
    connectionInfoResource,
    connectionExecutionContextService,
    sqlQueryResultService,
    dataViewerDataChangeConfirmationService,
    dataViewerService,
    sqlDataSourceService,
    dataViewerSettingsService,
    sqlEditorPermissionService,
  );
}
