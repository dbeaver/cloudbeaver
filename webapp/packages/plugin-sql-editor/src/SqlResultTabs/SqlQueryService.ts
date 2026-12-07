/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  type ConnectionExecutionContextService,
  type ConnectionInfoResource,
  createConnectionParam,
  type IConnectionExecutionContextInfo,
} from '@cloudbeaver/core-connections';
import type { NotificationService } from '@cloudbeaver/core-events';
import { ExecutionContext, Executor, ExecutorInterrupter, type IExecutor } from '@cloudbeaver/core-executor';
import {
  DatabaseDataModel,
  type DataViewerDataChangeConfirmationService,
  type DataViewerService,
  type DataViewerSettingsService,
  IDatabaseDataEditAction,
  type IDatabaseDataModel,
  type TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import type { IResultGroup, ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { QueryDataSource } from '../QueryDataSource.js';
import type { ISqlDataSource } from '../SqlDataSource/ISqlDataSource.js';
import type { SqlDataSourceService } from '../SqlDataSource/SqlDataSourceService.js';
import type { SqlEditorPermissionService } from '../SqlEditorPermissionService.js';
import { sqlQueryExecutionContext } from './sqlQueryExecutionContext.js';
import type { SqlQueryResultService } from './SqlQueryResultService.js';
import { canMutateSqlResultTabs, mutateSqlResultTabs, type SqlResultTabMutation } from './SqlResultTabMutation.js';

interface IQueryExecutionOptions {
  mutateResultTabs?: SqlResultTabMutation;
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

type UpdateStatistics = (update: (current: Readonly<IQueryExecutionStatistics>) => IQueryExecutionStatistics) => void;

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
  private readonly statisticsMap = new Map<string, { snapshot: IQueryExecutionStatistics }>();
  private readonly statisticsListeners = new Map<string, Set<() => void>>();
  readonly onQueryExecution: IExecutor<ISqlEditorTabState>;
  readonly onScriptQueryError: IExecutor<ISqlScriptQueryError>;

  constructor(
    private readonly createQueryDataSource: () => QueryDataSource,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly notificationService: NotificationService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    protected readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly sqlQueryResultService: SqlQueryResultService,
    private readonly dataViewerDataChangeConfirmationService: DataViewerDataChangeConfirmationService,
    private readonly dataViewerService: DataViewerService,
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
    private readonly sqlEditorPermissionService: SqlEditorPermissionService,
  ) {
    this.onQueryExecution = new Executor();
    this.onScriptQueryError = new Executor();
  }

  getStatistics(tabId: string): IQueryExecutionStatistics | undefined {
    return this.statisticsMap.get(tabId)?.snapshot;
  }

  subscribeStatistics(tabId: string, listener: () => void): () => void {
    let listeners = this.statisticsListeners.get(tabId);

    if (!listeners) {
      listeners = new Set();
      this.statisticsListeners.set(tabId, listeners);
    }

    const subscription = () => listener();
    listeners.add(subscription);

    return () => {
      if (listeners.delete(subscription) && listeners.size === 0) {
        this.statisticsListeners.delete(tabId);
      }
    };
  }

  initDatabaseDataModels(
    editorState: ISqlEditorTabState,
    mutate?: SqlResultTabMutation,
    dataSource: ISqlDataSource | undefined = this.sqlDataSourceService.get(editorState.editorId),
  ): void {
    if (!dataSource) {
      return;
    }

    const databaseModels = dataSource.databaseModels;
    const ownsSource = () => this.sqlDataSourceService.get(editorState.editorId) === dataSource;
    const isCurrent = () => ownsSource() && dataSource.databaseModels === databaseModels && canMutateSqlResultTabs(mutate);

    mutateSqlResultTabs(editorState, mutate, current => {
      const groups = this.sqlQueryResultService.getGroups(current).filter(group => !databaseModels.some(model => model.id === group.modelId));

      for (const group of groups) {
        if (!isCurrent()) {
          return;
        }

        if (this.sqlQueryResultService.getGroup(current, group.groupId) === group) {
          this.sqlQueryResultService.removeGroup(current, group.groupId);
        }
      }

      let first = true;

      for (const model of databaseModels) {
        if (!isCurrent()) {
          return;
        }

        this.tableViewerStorageService.add(model);

        if (!isCurrent() || !this.ownsModel(model)) {
          continue;
        }

        this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);

        if (this.sqlQueryResultService.getModelGroup(current, model.id)) {
          continue;
        }

        const group = this.sqlQueryResultService.createGroup(current, model.id, model.source.options?.query ?? '');
        const ownsDatasourceModel = () => ownsSource() && dataSource.databaseModels.includes(model);
        this.switchTabToActiveRequest(editorState, group, model, mutate, ownsDatasourceModel);
        this.sqlQueryResultService.updateGroupTabs(current, model, group.groupId, first);

        model.onRequest.addHandler(event => {
          if (event.stage === 'after' && event.model === model && ownsDatasourceModel()) {
            this.mutateOwnedGroup(editorState, mutate, group, model, live => {
              this.sqlQueryResultService.updateGroupTabs(live, model, group.groupId);
            });
          }
        });

        first = false;
      }
    });
  }

  async executeEditorQuery(editorState: ISqlEditorTabState, query: string, inNewTab: boolean, mutate?: SqlResultTabMutation): Promise<void> {
    const execution = await this.prepareExecution(editorState, mutate);

    if (!execution?.isCurrent()) {
      return;
    }

    const { handle: executionContext, info: contextInfo, isCurrent } = execution;
    let source: QueryDataSource | undefined;
    let unpublishedModel: IDatabaseDataModel<QueryDataSource> | undefined;
    let target: { group: IResultGroup; model: IDatabaseDataModel<QueryDataSource> } | undefined;
    let isNewTabCreated = false;

    try {
      const connectionKey = createConnectionParam(contextInfo.projectId, contextInfo.connectionId);

      if (!this.sqlEditorPermissionService.isScriptExecutionEnabled(connectionKey)) {
        throw new Error('Script execution is not allowed');
      }

      const connectionInfo = await this.connectionInfoResource.load(connectionKey);

      if (!isCurrent()) {
        return;
      }

      mutateSqlResultTabs(editorState, mutate, current => {
        let group = inNewTab ? null : this.sqlQueryResultService.getSelectedGroup(current);
        let model: IDatabaseDataModel<QueryDataSource>;

        if (!group) {
          source = this.createQueryDataSource();

          model = unpublishedModel = new DatabaseDataModel(source);
          this.tableViewerStorageService.add(model);

          if (!isCurrent() || !this.ownsModel(model)) {
            return;
          }

          this.dataViewerService.trackDataAccess(model);
          this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);

          if (!isCurrent() || !this.ownsModel(model)) {
            return;
          }

          group = this.sqlQueryResultService.createGroup(current, model.id, query);
          this.switchTabToActiveRequest(editorState, group, model, mutate);
          isNewTabCreated = true;
        } else {
          const stored = this.tableViewerStorageService.get<IDatabaseDataModel<QueryDataSource>>(group.modelId);

          if (!stored) {
            return;
          }

          model = stored;
          source = model.source;
          group.query = query;
        }

        model.source
          .setExecutionContext(executionContext)
          .setSupportedDataFormats(connectionInfo.supportedDataFormats)
          .setKeepExecutionContextOnDispose(true)
          .setOptions({
            query,
            connectionKey,
            constraints: [],
            whereFilter: '',
            readLogs: !!current.outputLogsTab,
          })
          .resetQueryParameters();

        this.sqlQueryResultService.updateGroupTabs(current, model, group.groupId, true);
        target = { group, model };
        unpublishedModel = undefined;
      });

      if (!target || !isCurrent() || !this.ownsGroup(editorState, target.group, target.model)) {
        return;
      }

      const { group, model } = target;
      const assertCurrent = () => {
        if (!isCurrent() || !this.ownsGroup(editorState, group, model)) {
          throw new Error('SQL execution was superseded');
        }
      };

      await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request(assertCurrent);

      if (!isCurrent()) {
        return;
      }

      this.mutateOwnedGroup(editorState, mutate, group, model, current => {
        model.setName(this.sqlQueryResultService.getTabNameForOrder(group.nameOrder, 0, model.source.getResults().length));
        this.sqlQueryResultService.updateGroupTabs(current, model, group.groupId);
      });
    } catch (exception: any) {
      if (!isCurrent() || (target && !this.ownsGroup(editorState, target.group, target.model))) {
        return;
      }

      // remove group if execution was cancelled
      if (source?.currentTask?.cancelled && isNewTabCreated && target) {
        const { group, model } = target;
        this.mutateOwnedGroup(editorState, mutate, group, model, current => {
          unpublishedModel = model;
          this.sqlQueryResultService.removeGroup(current, group.groupId);
        });

        const message = 'Query execution has been canceled';
        this.notificationService.logException(exception, 'Query execution Error', message);

        return;
      } else if (!source) {
        this.notificationService.logException(exception, 'Query execution Error', exception.message);
      }

      throw exception;
    } finally {
      if (unpublishedModel) {
        await this.disposeUnpublishedModel(unpublishedModel);
      }
    }
  }

  async executeQueries(editorState: ISqlEditorTabState, queries: string[], options?: IQueryExecutionOptions): Promise<void> {
    const mutate = options?.mutateResultTabs;
    const execution = await this.prepareExecution(editorState, mutate);

    if (!execution?.isCurrent()) {
      return;
    }

    const { handle: executionContext, info: contextInfo, isCurrent } = execution;
    let updateStatistics: UpdateStatistics | undefined;
    let model: IDatabaseDataModel<QueryDataSource> | undefined;

    try {
      const connectionKey = createConnectionParam(contextInfo.projectId, contextInfo.connectionId);

      if (!this.sqlEditorPermissionService.isScriptExecutionEnabled(connectionKey)) {
        throw new Error('Script execution is not allowed');
      }

      const groupNameOrder = this.sqlQueryResultService.getGroupNameOrder(editorState);

      const connectionInfo = await this.connectionInfoResource.load(connectionKey);

      if (!isCurrent()) {
        return;
      }

      mutateSqlResultTabs(editorState, mutate, current => {
        const statisticsTab = this.sqlQueryResultService.createStatisticsTab(current);

        updateStatistics = this.createStatistics(statisticsTab.tabId, queries.length);
        current.currentTabId = statisticsTab.tabId;
      });

      if (!updateStatistics) {
        return;
      }

      let source: QueryDataSource | undefined;
      let resultCount = 0;
      let skipErrors = false;

      for (let i = 0; i < queries.length && isCurrent(); i++) {
        const query = queries[i]!;

        options?.onQueryExecutionStart?.(query, i);

        if (!isCurrent()) {
          break;
        }

        if (!model || !source) {
          source = this.createQueryDataSource();

          model = new DatabaseDataModel(source);
          this.tableViewerStorageService.add(model);

          if (!isCurrent() || !this.ownsModel(model)) {
            break;
          }

          this.dataViewerService.trackDataAccess(model);
          this.dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);
        }

        const pendingModel = model;
        const ownsPendingModel = () => isCurrent() && this.ownsModel(pendingModel);
        const assertCurrent = () => {
          if (!ownsPendingModel()) {
            throw new Error('SQL execution was superseded');
          }
        };

        const isOutputLogsTabOpened = !!editorState.outputLogsTab;

        if (!ownsPendingModel()) {
          break;
        }

        updateStatistics(current => (current.modelId === pendingModel.id ? current : { ...current, modelId: pendingModel.id }));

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
          if (!ownsPendingModel()) {
            break;
          }

          await model.setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0).request(assertCurrent);
        } catch (exception: any) {
          if (!ownsPendingModel()) {
            break;
          }

          options?.onQueryExecuted?.(query, i, false);

          if (!ownsPendingModel()) {
            break;
          }

          let resolution: SqlScriptErrorResolution = source.cancelled ? 'stop' : 'skip';

          if (resolution !== 'stop' && !skipErrors) {
            const operations = source.onOperation;
            const preventStaleRetry: Parameters<typeof operations.addPostHandler>[0] = ({ stage }, context) => {
              if (stage !== 'after' && !ownsPendingModel()) {
                ExecutorInterrupter.interrupt(context);
              }
            };

            operations.addPostHandler(preventStaleRetry);

            try {
              const contexts = await this.onScriptQueryError.execute({ editorState, model, query, error: exception });

              if (!ownsPendingModel()) {
                break;
              }

              resolution = contexts.getContext(SqlScriptErrorContext).resolution ?? 'stop';
            } catch (error) {
              if (!ownsPendingModel()) {
                break;
              }

              throw error;
            } finally {
              operations.removePostHandler(preventStaleRetry);
            }
          }

          if (resolution !== 'recovered') {
            skipErrors ||= resolution === 'skip-all';

            const published = mutateSqlResultTabs(editorState, mutate, current => {
              const group = this.sqlQueryResultService.createGroup(current, pendingModel.id, query);
              this.sqlQueryResultService.updateGroupTabs(current, pendingModel, group.groupId, true, resultCount);
            });

            if (!published) {
              break;
            }

            model = source = undefined;

            if (resolution === 'stop') {
              break;
            }

            continue;
          }
        }

        if (!ownsPendingModel()) {
          break;
        }

        const cancelled = model.source.cancelled;

        const { requestInfo, results } = source;
        updateStatistics(current => ({
          ...current,
          executedQueries: current.executedQueries + 1,
          executeTime: current.executeTime + requestInfo.requestDuration,
          updatedRows: results.reduce((total, result) => total + result.updateRowCount, current.updatedRows),
        }));

        if (source.results.some(result => result.data)) {
          resultCount = resultCount + 1;

          const published = mutateSqlResultTabs(editorState, mutate, current => {
            const group = this.sqlQueryResultService.createGroup(current, pendingModel.id, query, groupNameOrder);
            pendingModel.setName(
              this.sqlQueryResultService.getTabNameForOrder(group.nameOrder, 0, pendingModel.source.getResults().length, resultCount),
            );

            this.switchTabToActiveRequest(editorState, group, pendingModel, mutate);
            this.sqlQueryResultService.updateGroupTabs(current, pendingModel, group.groupId, false, resultCount);
          });

          if (!published) {
            break;
          }

          model = source = undefined;
        }

        options?.onQueryExecuted?.(query, i, true);

        if (cancelled) {
          break;
        }
      }
    } catch (exception: any) {
      if (!isCurrent()) {
        return;
      }

      this.notificationService.logException(exception, 'Query execution Error', exception.message);
      throw exception;
    } finally {
      updateStatistics?.(current => (current.modelId === null ? current : { ...current, modelId: null }));

      if (model) {
        await this.disposeUnpublishedModel(model);
      }
    }
  }

  removeStatisticsTab(state: ISqlEditorTabState, tabId: string): void {
    this.sqlQueryResultService.removeStatisticsTab(state, tabId);

    if (this.statisticsMap.delete(tabId)) {
      this.notifyStatistics(tabId);
    }
  }

  private createStatistics(tabId: string, queries: number): UpdateStatistics {
    const snapshot: IQueryExecutionStatistics = { queries, executedQueries: 0, executeTime: 0, updatedRows: 0, modelId: null };
    const entry = { snapshot: Object.freeze(snapshot) };
    this.statisticsMap.set(tabId, entry);
    this.notifyStatistics(tabId);

    return update => {
      if (this.statisticsMap.get(tabId) !== entry) {
        return;
      }

      const current = entry.snapshot;
      const next = update(current);

      if (next !== current) {
        entry.snapshot = Object.freeze(next);
        this.notifyStatistics(tabId);
      }
    };
  }

  private notifyStatistics(tabId: string): void {
    const listeners = this.statisticsListeners.get(tabId);

    if (!listeners) {
      return;
    }

    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
  }

  private async prepareExecution(editorState: ISqlEditorTabState, mutate?: SqlResultTabMutation) {
    const ownsEditor = () => canMutateSqlResultTabs(mutate);

    if (!ownsEditor()) {
      return undefined;
    }

    const dataSource = this.sqlDataSourceService.get(editorState.editorId);
    const initialBinding = this.sqlDataSourceService.getExecutionContext(dataSource);
    const previous = initialBinding?.handle;
    const initialInfo = previous?.context;
    const admitted = initialInfo ? previous : undefined;

    const context = new ExecutionContext(editorState);
    const creator = this.onQueryExecution.contextCreators.get(sqlQueryExecutionContext);

    if (creator) {
      context.addContextCreators([[sqlQueryExecutionContext, creator]]);
    }

    const { selection } = context.getContext(sqlQueryExecutionContext);
    const contexts = await this.onQueryExecution.execute(editorState, context);
    const initialized = contexts.getContext(sqlQueryExecutionContext);
    const handle = initialized.handle ?? admitted;
    const info = handle?.context;
    const binding = this.sqlDataSourceService.getExecutionContext(dataSource);
    const selected = dataSource?.executionContext;

    if (!dataSource || !handle || !info || !selected || binding?.handle !== handle || selection === null) {
      return undefined;
    }

    if (
      (admitted &&
        (handle !== admitted || initialBinding !== binding || !sameSelection(info, initialInfo) || (selection && !selection.isCurrent()))) ||
      (!admitted && (!initialized.isCurrent?.() || !selection)) ||
      (selection &&
        (!selection.isCurrentIntent() ||
          binding.session !== selection.session ||
          info.projectId !== selection.info.projectId ||
          info.connectionId !== selection.info.connectionId))
    ) {
      return undefined;
    }

    const selectedInfo = { ...selected };
    const isInitializedCurrent = initialized.isCurrent;
    const isCurrent = () =>
      ownsEditor() &&
      (!isInitializedCurrent || isInitializedCurrent()) &&
      (!selection || selection.isCurrentIntent()) &&
      this.sqlDataSourceService.get(editorState.editorId) === dataSource &&
      this.sqlDataSourceService.getExecutionContext(dataSource) === binding &&
      sameSelection(dataSource.executionContext, selectedInfo) &&
      sameSelection(handle.context, info);

    return { handle, info, isCurrent };
  }

  private ownsModel(model: IDatabaseDataModel<QueryDataSource>): boolean {
    return this.tableViewerStorageService.get<IDatabaseDataModel<QueryDataSource>>(model.id) === model;
  }

  private ownsGroup(state: ISqlEditorTabState, group: IResultGroup, model: IDatabaseDataModel<QueryDataSource>): boolean {
    return group.modelId === model.id && this.sqlQueryResultService.getGroup(state, group.groupId) === group && this.ownsModel(model);
  }

  private mutateOwnedGroup(
    state: ISqlEditorTabState,
    mutate: SqlResultTabMutation | undefined,
    group: IResultGroup,
    model: IDatabaseDataModel<QueryDataSource>,
    update: (state: ISqlEditorTabState) => void,
  ): void {
    mutateSqlResultTabs(state, mutate, current => {
      if (this.ownsGroup(current, group, model)) {
        update(current);
      }
    });
  }

  private async disposeUnpublishedModel(model: IDatabaseDataModel<QueryDataSource>): Promise<void> {
    try {
      await model.dispose();
    } catch (error: any) {
      this.notificationService.logException(error, undefined, undefined, true);
    } finally {
      if (this.ownsModel(model)) {
        this.tableViewerStorageService.remove(model.id);
      }
    }
  }

  private switchTabToActiveRequest(
    editorState: ISqlEditorTabState,
    group: IResultGroup,
    model: IDatabaseDataModel<QueryDataSource>,
    mutate?: SqlResultTabMutation,
    ownsDatasourceModel?: () => boolean,
  ): void {
    model.onRequest.addPostHandler(event => {
      if (event.stage !== 'request' || event.model !== model || ownsDatasourceModel?.() === false) {
        return;
      }

      this.mutateOwnedGroup(editorState, mutate, group, model, current => {
        if (this.sqlQueryResultService.getSelectedGroup(current) === group) {
          return;
        }

        const results = model.source.getResults();
        const index = results.findIndex(result => model.source.tryGetAction(result, IDatabaseDataEditAction)?.isEdited());

        if (index !== -1 && model.source.executionContext?.context) {
          this.sqlQueryResultService.selectResult(current, group.groupId, index);
        }
      });
    });
  }
}

function sameSelection(a: IConnectionExecutionContextInfo | undefined, b: IConnectionExecutionContextInfo | undefined): boolean {
  return (
    a?.id === b?.id &&
    a?.projectId === b?.projectId &&
    a?.connectionId === b?.connectionId &&
    a?.defaultCatalog === b?.defaultCatalog &&
    a?.defaultSchema === b?.defaultSchema
  );
}
