/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { ConnectionExecutionContextService, ConnectionInfoResource, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { AsyncTaskInfoEventHandler, AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import {
  DatabaseDataAccessMode,
  DatabaseDataModel,
  DataViewerSettingsService,
  type IDatabaseDataModel,
  TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';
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
  ConnectionExecutionContextService,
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
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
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

  getResult(tabId: string, key: string): IDatabaseDataModel<QueryDataSource> | undefined {
    const modelId = this.getContext(tabId)?.modelIds.get(key);

    return modelId ? this.tableViewerStorageService.get<IDatabaseDataModel<QueryDataSource>>(modelId) : undefined;
  }

  async open(tab: ITab<INotebookTabState>, document: NotebookDocument): Promise<void> {
    const executionContext = await this.resourceManagerScriptsService.getExecutionContextInfo(tab.handlerState.resourceKey).catch(error => {
      this.notificationService.logException(error, 'plugin_notebook_connection_error');
      return undefined;
    });

    if (this.notebookEditorService.getDocument(tab.id) !== document) {
      return;
    }

    const disposeResult = async (modelId: string) => {
      const model = this.tableViewerStorageService.get(modelId);

      this.tableViewerStorageService.remove(modelId);

      try {
        await model?.dispose();
      } catch (error) {
        this.notificationService.logException(error as Error, 'plugin_notebook_dispose_error');
      }
    };

    const context = new NotebookExecutionContext(document, disposeResult, executionContext, this.connectionExecutionContextService);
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

    if (!context) {
      return false;
    }

    try {
      const next = key ? await this.sqlEditorService.initContext(key, catalog, schema) : undefined;

      if (key && !next?.context) {
        return false;
      }

      if (this.getContext(tab.id) !== context) {
        await next?.destroy();
        return false;
      }

      const previous = context.getLiveContext();

      context.executionContext = next?.context;
      await context.clearResults();
      await previous?.destroy();
      await this.saveConnection(tab, context);

      return true;
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_connection_error');
      return false;
    }
  }

  async updateContainer(tab: ITab<INotebookTabState>, catalog?: string, schema?: string): Promise<boolean> {
    const context = this.getContext(tab.id);

    if (!context?.connectionKey) {
      return false;
    }

    const execution = context.getLiveContext();

    if (!execution) {
      return this.setConnection(tab, context.connectionKey, catalog, schema);
    }

    try {
      const info = await execution.update(catalog, schema);

      if (this.getContext(tab.id) !== context || context.getLiveContext() !== execution) {
        return false;
      }

      context.executionContext = info;
      await context.clearResults();
      await this.saveConnection(tab, context);

      return true;
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_connection_error');
      return false;
    }
  }

  canExecute(context: NotebookExecutionContext): boolean {
    return !!context.connectionKey && this.sqlEditorPermissionService.isScriptExecutionEnabled(context.connectionKey);
  }

  async execute(tabId: string, cell: NotebookCellModel): Promise<void> {
    const context = this.getContext(tabId);
    const connectionKey = context?.connectionKey;

    if (!context || !connectionKey || !this.canExecute(context) || !cell.source.trim() || this.getResult(tabId, cell.key)?.isLoading()) {
      return;
    }

    const info = context.info;
    const previousModelId = context.modelIds.get(cell.key);
    let model: IDatabaseDataModel<QueryDataSource> | undefined;

    try {
      if (!context.getLiveContext()) {
        await context.initialize(async () => {
          const execution = await this.sqlEditorService.initContext(connectionKey, info?.defaultCatalog, info?.defaultSchema);

          if (this.getContext(tabId) !== context || context.info !== info) {
            await execution?.destroy();
          } else if (execution?.context) {
            context.executionContext = execution.context;
          }
        });
      }

      const execution = context.getLiveContext();
      const current = execution?.context;

      if (!current || current.connectionId !== connectionKey.connectionId || current.projectId !== connectionKey.projectId) {
        return;
      }

      const connection = await this.connectionInfoResource.load(connectionKey);
      const { queries } = await this.sqlEditorService.parseSQLScript(connectionKey.projectId, connectionKey.connectionId, cell.source);
      const query = queries[0];

      const notebookContextChanged = this.getContext(tabId) !== context;
      const executionContextChanged = context.getLiveContext()?.context !== current;
      const cellRemoved = !context.document.cells.includes(cell);
      const cellResultChanged = context.modelIds.get(cell.key) !== previousModelId;

      if (notebookContextChanged || executionContextChanged || cellRemoved || cellResultChanged || !this.canExecute(context)) {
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
        .setExecutionContext(execution)
        .setKeepExecutionContextOnDispose(true)
        .setSupportedDataFormats(connection.supportedDataFormats)
        .setAccess(DatabaseDataAccessMode.Readonly)
        .setOptions({ query: cell.source.substring(query.start, query.end), connectionKey, constraints: [], whereFilter: '', readLogs: false });

      model = this.tableViewerStorageService.add(new DatabaseDataModel(source));

      context.modelIds.set(cell.key, model.id);

      await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request();
    } catch (error) {
      const active = !model || context.modelIds.get(cell.key) === model.id;

      if (active && !model?.source.cancelled && this.getContext(tabId) === context && context.document.cells.includes(cell)) {
        this.notificationService.logException(error as Error, 'plugin_notebook_execute_error');
      }

      if (!model) {
        return;
      }

      if (active) {
        return context.replaceResult(cell.key, previousModelId);
      }
    }

    if (previousModelId) {
      await context.disposeResult(previousModelId);
    }
  }

  private async saveConnection(tab: ITab<INotebookTabState>, context: NotebookExecutionContext): Promise<void> {
    const project = tab.projectId && this.projectInfoResource.get(tab.projectId);

    if (project && this.notebookEditorService.canEdit(project) && this.getContext(tab.id) === context) {
      await this.resourceManagerScriptsService.setExecutionContextInfo(tab.handlerState.resourceKey, context.info);
    }
  }
}
