/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { ConnectionInfoResource, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { AsyncTaskInfoEventHandler, AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { DatabaseDataAccessMode, DatabaseDataModel, DataViewerSettingsService, TableViewerStorageService } from '@cloudbeaver/plugin-data-viewer';
import type { ITab } from '@cloudbeaver/plugin-navigation-tabs';
import { ResourceManagerScriptsService } from '@cloudbeaver/plugin-resource-manager-scripts';
import { QueryDataSource, SqlEditorPermissionService, SqlEditorService } from '@cloudbeaver/plugin-sql-editor';

import type { NotebookCellModel } from './NotebookCellModel.js';
import type { NotebookDocument } from './NotebookDocument.js';
import { NotebookEditorService } from './NotebookEditorService.js';
import { NotebookExecutionContext } from './NotebookExecutionContext.js';
import type { INotebookTabState } from './NotebookTabService.js';

@injectable(() => [
  IServiceProvider,
  CommonDialogService,
  AsyncTaskInfoEventHandler,
  GraphQLService,
  AsyncTaskInfoService,
  TableViewerStorageService,
  DataViewerSettingsService,
  SqlEditorService,
  SqlEditorPermissionService,
  ConnectionInfoResource,
  ResourceManagerScriptsService,
  ProjectInfoResource,
  NotebookEditorService,
  NotificationService,
])
export class NotebookExecutionService {
  private readonly contexts = new Map<string, NotebookExecutionContext>();

  constructor(
    private readonly serviceProvider: IServiceProvider,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
    private readonly graphQLService: GraphQLService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
    private readonly sqlEditorService: SqlEditorService,
    private readonly sqlEditorPermissionService: SqlEditorPermissionService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly resourceManagerScriptsService: ResourceManagerScriptsService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly notebookEditorService: NotebookEditorService,
    private readonly notificationService: NotificationService,
  ) {
    makeObservable<this, 'contexts'>(this, { contexts: observable.shallow });
  }

  getContext(tabId: string): NotebookExecutionContext | undefined {
    return this.contexts.get(tabId);
  }

  async open(tab: ITab<INotebookTabState>, document: NotebookDocument): Promise<void> {
    const association = await this.resourceManagerScriptsService.getExecutionContextInfo(tab.handlerState.resourceKey).catch(error => {
      this.notificationService.logException(error, 'plugin_notebook_connection_error');
      return undefined;
    });

    if (this.notebookEditorService.getDocument(tab.id) !== document) {
      return;
    }

    const context = new NotebookExecutionContext(document, association, async model => {
      this.tableViewerStorageService.remove(model.id);

      try {
        await model.dispose();
      } catch (error) {
        this.notificationService.logException(error as Error, 'plugin_notebook_dispose_error');
      }
    });

    this.contexts.set(tab.id, context);
  }

  async dispose(tabId: string): Promise<void> {
    const context = this.contexts.get(tabId);

    this.contexts.delete(tabId);

    try {
      await context?.dispose();
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_dispose_error');
    }
  }

  async setConnection(tab: ITab<INotebookTabState>, key: IConnectionInfoParams | null, catalog?: string, schema?: string): Promise<boolean> {
    const context = this.getContext(tab.id);

    if (!context || context.busy) {
      return false;
    }

    context.connecting = true;

    try {
      const previous = context.execution;
      const next = key ? await this.sqlEditorService.initContext(key, catalog, schema) : undefined;

      if (key && !next?.context) {
        return false;
      }

      if (this.getContext(tab.id) !== context) {
        await next?.destroy();
        return false;
      }

      context.setConnection(next ?? undefined);
      await context.clearResults();
      await previous?.destroy();
      await this.saveConnection(tab, context);

      return true;
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_connection_error');
      return false;
    } finally {
      context.connecting = false;
    }
  }

  async updateContainer(tab: ITab<INotebookTabState>, catalog?: string, schema?: string): Promise<boolean> {
    const context = this.getContext(tab.id);

    if (!context?.connectionKey || context.busy) {
      return false;
    }

    if (!context.execution?.context) {
      return this.setConnection(tab, context.connectionKey, catalog, schema);
    }

    context.connecting = true;

    try {
      await context.execution.update(catalog, schema);
      context.setConnection(context.execution);
      await context.clearResults();
      await this.saveConnection(tab, context);

      return true;
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_connection_error');
      return false;
    } finally {
      context.connecting = false;
    }
  }

  canExecute(context: NotebookExecutionContext): boolean {
    return !!context.connectionKey && this.sqlEditorPermissionService.isScriptExecutionEnabled(context.connectionKey);
  }

  async execute(tabId: string, cell: NotebookCellModel): Promise<void> {
    const context = this.getContext(tabId);
    const connectionKey = context?.connectionKey;

    if (!context || !connectionKey || context.busy || !this.canExecute(context) || !cell.source.trim()) {
      return;
    }

    context.runningCell = cell.key;

    try {
      await context.clearResult(cell.key);

      if (this.getContext(tabId) !== context || !context.document.cells.includes(cell)) {
        return;
      }

      if (!context.execution?.context) {
        const execution = await this.sqlEditorService.initContext(connectionKey, context.info?.defaultCatalog, context.info?.defaultSchema);

        if (!execution?.context) {
          return;
        }

        if (this.getContext(tabId) !== context) {
          await execution.destroy();
          return;
        }

        context.setConnection(execution);
      }

      const connection = await this.connectionInfoResource.load(connectionKey);
      const { queries } = await this.sqlEditorService.parseSQLScript(connectionKey.projectId, connectionKey.connectionId, cell.source);
      const query = queries[0];

      if (this.getContext(tabId) !== context || !context.execution?.context || !context.document.cells.includes(cell) || !this.canExecute(context)) {
        return;
      }

      if (!query || queries.length !== 1) {
        this.notificationService.logError({ title: 'plugin_notebook_single_statement' });
        return;
      }

      const source = new QueryDataSource(
        this.serviceProvider,
        this.commonDialogService,
        this.asyncTaskInfoEventHandler,
        this.graphQLService,
        this.asyncTaskInfoService,
      );

      source
        .setExecutionContext(context.execution)
        .setKeepExecutionContextOnDispose(true)
        .setSupportedDataFormats(connection.supportedDataFormats)
        .setAccess(DatabaseDataAccessMode.Readonly)
        .setOptions({ query: cell.source.substring(query.start, query.end), connectionKey, constraints: [], whereFilter: '', readLogs: false });

      const model = this.tableViewerStorageService.add(new DatabaseDataModel(source));

      context.results.set(cell.key, model);

      await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request();
    } catch (error) {
      const model = context.results.get(cell.key);

      if (model?.source.cancelled) {
        await context.clearResult(cell.key);
      } else if (!model?.source.error && this.getContext(tabId) === context && context.document.cells.includes(cell)) {
        this.notificationService.logException(error as Error, 'plugin_notebook_execute_error');
      }
    } finally {
      context.runningCell = undefined;
    }
  }

  async cancel(tabId: string, key: string): Promise<void> {
    const model = this.getContext(tabId)?.results.get(key);

    if (model?.source.canCancel) {
      try {
        await model.cancel();
      } catch (error) {
        this.notificationService.logException(error as Error, 'plugin_notebook_cancel_error');
      }
    }
  }

  private async saveConnection(tab: ITab<INotebookTabState>, context: NotebookExecutionContext): Promise<void> {
    const project = tab.projectId && this.projectInfoResource.get(tab.projectId);

    if (project && this.notebookEditorService.canEdit(project) && this.getContext(tab.id) === context) {
      await this.resourceManagerScriptsService.setExecutionContextInfo(tab.handlerState.resourceKey, context.info);
    }
  }
}
