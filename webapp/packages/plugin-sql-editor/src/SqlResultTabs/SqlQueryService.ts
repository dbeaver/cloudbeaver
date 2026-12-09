/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { makeObservable, observable } from 'mobx';

import {
  ConnectionExecutionContexts,
  type ConnectionExecutionContextService,
  ConnectionInfo,
  type ConnectionInfoResource,
  createConnectionParam,
} from '@cloudbeaver/core-connections';
import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { AsyncTaskEvents, type AsyncTaskInfoEventHandler, type AsyncTaskInfoService, AsyncTasks } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';
import {
  DatabaseDataModel,
  type DatabaseDataSourceDependencies,
  DataViewerAccess,
  DataViewerChangeConfirmation,
  type DataViewerDataChangeConfirmationService,
  DataViewerPreferences,
  type DataViewerService,
  type DataViewerSettingsService,
  IDatabaseDataEditAction,
  type IDatabaseDataModel,
  ResultSourceActions,
  TableViewerStorage,
  type TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import type { IResultGroup, ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { QueryDataSource } from '../QueryDataSource.js';
import { SqlDataSources, type SqlDataSourceService } from '../SqlDataSource/SqlDataSourceService.js';
import { SqlQueryResults, type SqlQueryResultService } from './SqlQueryResultService.js';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { CommonDialogs, type CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { SqlEditorPermissionService } from '../SqlEditorPermissionService.js';
import { SqlEditorPermissions } from '../SqlEditorPermissions.js';

interface IQueryExecutionOptions {
  onQueryExecutionStart?: (query: string, index: number) => void;
  onQueryExecuted?: (query: string, index: number, success: boolean) => void;
}

export interface IQueryExecutionStatistics {
  queries: number;
  executedQueries: number;
  updatedRows: number;
  executeTime: number;
  modelId: string | null;
}

export interface ISqlScriptQueryError {
  editorState: ISqlEditorTabState;
  model: IDatabaseDataModel<QueryDataSource>;
  query: string;
  error: Error;
}

export type SqlScriptErrorResolution = 'recovered' | 'skip' | 'skip-all' | 'stop';

interface ISqlScriptErrorContext {
  resolution: SqlScriptErrorResolution | undefined;
  setResolution: (resolution: SqlScriptErrorResolution) => void;
}

export function SqlScriptErrorContext(): ISqlScriptErrorContext {
  return {
    resolution: undefined,
    setResolution(resolution: SqlScriptErrorResolution) {
      this.resolution = resolution;
    },
  };
}

export class SqlQueryService {
  private readonly statisticsMap: Map<string, IQueryExecutionStatistics>;
  readonly onQueryExecution: IExecutor<ISqlEditorTabState>;
  readonly onScriptQueryError: IExecutor<ISqlScriptQueryError>;

  constructor(
    private readonly resultSourceDependencies: DatabaseDataSourceDependencies,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly graphQLService: GraphQLService,
    private readonly notificationService: NotificationService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly sqlQueryResultService: SqlQueryResultService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly dataViewerDataChangeConfirmationService: DataViewerDataChangeConfirmationService,
    private readonly dataViewerService: DataViewerService,
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
    private readonly sqlEditorPermissionService: Pick<SqlEditorPermissionService, 'isScriptExecutionEnabled'>,
  ) {
    this.statisticsMap = new Map();
    this.onQueryExecution = new Executor();
    this.onScriptQueryError = new Executor();

    makeObservable<this, 'statisticsMap'>(this, {
      statisticsMap: observable,
    });
  }

  getStatistics(tabId: string): IQueryExecutionStatistics | undefined {
    return this.statisticsMap.get(tabId);
  }

  initDatabaseDataModels(editorState: ISqlEditorTabState) {
    const dataSource = this.sqlDataSourceService.get(editorState.editorId);
    const databaseModels = dataSource?.databaseModels;

    if (!databaseModels) {
      return;
    }

    const groups = this.sqlQueryResultService.getGroups(editorState).filter(group => !databaseModels.some(model => model.id === group.modelId));

    for (const group of groups) {
      this.sqlQueryResultService.removeGroup(editorState, group.groupId);
    }

    let first = true;

    for (const model of databaseModels) {
      this.tableViewerStorageService.add(model);
      this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);

      let tabGroup = this.sqlQueryResultService.getModelGroup(editorState, model.id);

      if (!tabGroup) {
        tabGroup = this.sqlQueryResultService.createGroup(editorState, model.id, model.source.options?.query ?? '');

        this.switchTabToActiveRequest(editorState, tabGroup, model);
        this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId, first);

        model.onRequest.addHandler(({ stage, model }) => {
          if (stage === 'after') {
            const tabGroup = this.sqlQueryResultService.getModelGroup(editorState, model.id);

            if (tabGroup) {
              this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId);
            }
          }
        });

        first = false;
      }
    }
  }

  async executeEditorQuery(editorState: ISqlEditorTabState, query: string, inNewTab: boolean): Promise<void> {
    await this.onQueryExecution.execute(editorState);
    let source: QueryDataSource | undefined;
    let tabGroup: IResultGroup | null = null;
    let isNewTabCreated = false;

    try {
      const dataSource = this.sqlDataSourceService.get(editorState.editorId);

      const contextInfo = dataSource?.executionContext;
      const executionContext = contextInfo && this.connectionExecutionContextService.get(contextInfo.id);

      if (!contextInfo || !executionContext) {
        console.error('executeEditorQuery executionContext is not provided');
        return;
      }

      const connectionKey = createConnectionParam(contextInfo.projectId, contextInfo.connectionId);

      if (!this.sqlEditorPermissionService.isScriptExecutionEnabled(connectionKey)) {
        throw new Error('Script execution is not allowed');
      }

      let model: IDatabaseDataModel<QueryDataSource>;

      const connectionInfo = await this.connectionInfoResource.load(connectionKey);
      tabGroup = this.sqlQueryResultService.getSelectedGroup(editorState);

      if (inNewTab || !tabGroup) {
        source = new QueryDataSource(
          this.resultSourceDependencies,
          this.commonDialogService,
          this.asyncTaskInfoEventHandler,
          this.graphQLService,
          this.asyncTaskInfoService,
        );

        model = this.tableViewerStorageService.add(new DatabaseDataModel(source));
        this.dataViewerService.trackDataAccess(model);
        this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);
        tabGroup = this.sqlQueryResultService.createGroup(editorState, model.id, query);
        this.switchTabToActiveRequest(editorState, tabGroup, model);

        isNewTabCreated = true;
      } else {
        model = this.tableViewerStorageService.get(tabGroup.modelId)!;
        source = model.source as QueryDataSource;
        tabGroup.query = query;
      }

      const isOutputLogsTabOpened = !!editorState.outputLogsTab;

      model.source
        .setExecutionContext(executionContext)
        .setSupportedDataFormats(connectionInfo.supportedDataFormats)
        .setKeepExecutionContextOnDispose(true)
        .setOptions({
          query: query,
          connectionKey,
          constraints: [],
          whereFilter: '',
          readLogs: isOutputLogsTabOpened,
        })
        .resetQueryParameters();

      this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId, true);

      await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request();

      model.setName(this.sqlQueryResultService.getTabNameForOrder(tabGroup.nameOrder, 0, model.source.getResults().length));
      this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId);
    } catch (exception: any) {
      // remove group if execution was cancelled
      if (source?.currentTask?.cancelled && isNewTabCreated) {
        this.sqlQueryResultService.removeGroup(editorState, tabGroup!.groupId);
        const message = 'Query execution has been canceled';
        this.notificationService.logException(exception, 'Query execution Error', message);

        return;
      } else if (!source) {
        this.notificationService.logException(exception, 'Query execution Error', exception.message);
      }

      throw exception;
    }
  }

  async executeQueries(editorState: ISqlEditorTabState, queries: string[], options?: IQueryExecutionOptions): Promise<void> {
    await this.onQueryExecution.execute(editorState);

    try {
      const dataSource = this.sqlDataSourceService.get(editorState.editorId);

      const contextInfo = dataSource?.executionContext;
      const executionContext = contextInfo && this.connectionExecutionContextService.get(contextInfo.id);

      if (!contextInfo || !executionContext) {
        console.error('executeEditorQuery executionContext is not provided');
        return;
      }

      const connectionKey = createConnectionParam(contextInfo.projectId, contextInfo.connectionId);

      if (!this.sqlEditorPermissionService.isScriptExecutionEnabled(connectionKey)) {
        throw new Error('Script execution is not allowed');
      }

      const groupNameOrder = this.sqlQueryResultService.getGroupNameOrder(editorState);

      const connectionInfo = await this.connectionInfoResource.load(connectionKey);

      const statisticsTab = this.sqlQueryResultService.createStatisticsTab(editorState);

      this.statisticsMap.set(statisticsTab.tabId, {
        queries: queries.length,
        executedQueries: 0,
        executeTime: 0,
        updatedRows: 0,
        modelId: null,
      });

      editorState.currentTabId = statisticsTab.tabId;

      const statistics = this.getStatistics(statisticsTab.tabId)!;

      let source: QueryDataSource | undefined;
      let model: IDatabaseDataModel<QueryDataSource> | undefined;
      let resultCount = 0;
      let skipErrors = false;

      for (let i = 0; i < queries.length; i++) {
        const query = queries[i]!;

        options?.onQueryExecutionStart?.(query, i);

        if (!model || !source) {
          source = new QueryDataSource(
            this.resultSourceDependencies,
            this.commonDialogService,
            this.asyncTaskInfoEventHandler,
            this.graphQLService,
            this.asyncTaskInfoService,
          );

          model = this.tableViewerStorageService.add(new DatabaseDataModel(source));
          this.dataViewerService.trackDataAccess(model);
          this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);
        }

        statistics.modelId = model.id;

        const isOutputLogsTabOpened = !!editorState.outputLogsTab;

        model.source
          .setExecutionContext(executionContext)
          .setSupportedDataFormats(connectionInfo.supportedDataFormats)
          .setKeepExecutionContextOnDispose(true)
          .setOptions({
            query,
            connectionKey,
            constraints: [],
            whereFilter: '',
            readLogs: isOutputLogsTabOpened,
          })
          .resetQueryParameters();

        try {
          await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request();
        } catch (exception: any) {
          options?.onQueryExecuted?.(query, i, false);

          let resolution: SqlScriptErrorResolution = source.cancelled ? 'stop' : 'skip';

          if (resolution !== 'stop' && !skipErrors) {
            const contexts = await this.onScriptQueryError.execute({ editorState, model, query, error: exception });
            resolution = contexts.getContext(SqlScriptErrorContext).resolution ?? 'stop';
          }

          if (resolution !== 'recovered') {
            skipErrors ||= resolution === 'skip-all';

            const tabGroup = this.sqlQueryResultService.createGroup(editorState, model.id, query);
            this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId, true, resultCount);

            model = source = undefined;

            if (resolution === 'stop') {
              break;
            }

            continue;
          }
        }

        const cancelled = model.source.cancelled;

        statistics.executedQueries++;
        statistics.executeTime += source.requestInfo.requestDuration;

        for (const result of source.results) {
          statistics.updatedRows += result.updateRowCount;
        }

        if (source.results.some(result => result.data)) {
          resultCount = resultCount + 1;

          const tabGroup = this.sqlQueryResultService.createGroup(editorState, model.id, query, groupNameOrder);
          model.setName(this.sqlQueryResultService.getTabNameForOrder(tabGroup.nameOrder, 0, model.source.getResults().length, resultCount));
          this.switchTabToActiveRequest(editorState, tabGroup, model);

          this.sqlQueryResultService.updateGroupTabs(editorState, model, tabGroup.groupId, false, resultCount);

          model = source = undefined;
        }

        options?.onQueryExecuted?.(query, i, true);

        if (cancelled) {
          break;
        }
      }

      statistics.modelId = null;

      if (model) {
        await model.dispose();
        this.tableViewerStorageService.remove(model.id);
      }
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Query execution Error', exception.message);
      throw exception;
    }
  }

  removeStatisticsTab(state: ISqlEditorTabState, tabId: string): void {
    this.sqlQueryResultService.removeStatisticsTab(state, tabId);
    this.statisticsMap.delete(tabId);
  }

  private switchTabToActiveRequest(editorState: ISqlEditorTabState, tabGroup: IResultGroup, model: IDatabaseDataModel<QueryDataSource>) {
    model.onRequest.addPostHandler(({ stage }) => {
      if (stage === 'request') {
        const activeGroupId = this.sqlQueryResultService.getSelectedGroup(editorState)?.groupId;

        for (const result of model.source.getResults()) {
          const editor = model.source.tryGetAction(result, IDatabaseDataEditAction);

          const edited = editor?.isEdited() && model.source.executionContext?.context;

          if (edited && activeGroupId !== tabGroup.groupId) {
            this.sqlQueryResultService.selectResult(editorState, tabGroup.groupId, model.source.getResults().indexOf(result));
            return;
          }
        }
      }
    });
  }
}

export class SqlQueries extends Context.Service<SqlQueries, { readonly service: Effect.Effect<SqlQueryService> }>()(
  '@cloudbeaver/plugin-sql-editor/SqlQueries',
) {
  static readonly layer = Layer.effect(
    SqlQueries,
    Effect.gen(function* makeSqlQueries() {
      const resultSourceActions = yield* ResultSourceActions;
      const storage = yield* TableViewerStorage;
      const results = yield* SqlQueryResults;
      const graphQL = yield* GraphQLTransport;
      const notifications = yield* Notifications;
      const connections = yield* ConnectionInfo;
      const executionContexts = yield* ConnectionExecutionContexts;
      const tasks = yield* AsyncTasks;
      const taskEvents = yield* AsyncTaskEvents;
      const dataSources = yield* SqlDataSources;
      const viewerPreferences = yield* DataViewerPreferences;
      const viewerAccess = yield* DataViewerAccess;
      const changeConfirmation = yield* DataViewerChangeConfirmation;
      const dialogs = yield* CommonDialogs;
      const permissions = yield* SqlEditorPermissions;

      const service = yield* Effect.cached(
        Effect.gen(function* acquireSqlQueryService() {
          const notificationService = yield* notifications.service;
          const connectionInfo = yield* connections.resource;
          const contextService = yield* executionContexts.service;
          const viewerSettings = yield* viewerPreferences.service;
          const dataViewer = yield* viewerAccess.service;
          const confirmation = yield* changeConfirmation.service;

          return new SqlQueryService(
            resultSourceActions,
            storage,
            graphQL,
            notificationService,
            connectionInfo,
            contextService,
            results,
            tasks.legacy,
            confirmation,
            dataViewer,
            dataSources,
            viewerSettings,
            dialogs,
            taskEvents,
            { isScriptExecutionEnabled: key => Effect.runSync(permissions.isScriptExecutionEnabled(key)) },
          );
        }),
      );

      return SqlQueries.of({ service });
    }),
  );
}
