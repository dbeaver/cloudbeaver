/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable, toJS } from 'mobx';

import { createConnectionParam, type IConnectionExecutionContext, type IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { executorHandlerFilter, type IExecutionContextProvider, type IExecutorHandler, type ITask } from '@cloudbeaver/core-executor';
import {
  AsyncTask,
  AsyncTaskInfoEventHandler,
  AsyncTaskInfoService,
  ClientEventId,
  ServerEventId,
  type IBaseAsyncTaskEvent,
  taskEventAdmissionContext,
} from '@cloudbeaver/core-root';
import {
  GraphQLService,
  ResultDataFormat,
  type SqlExecuteInfo,
  type SqlQueryResults,
  type AsyncUpdateResultsDataBatchMutationVariables,
  type AsyncTaskInfo,
  type WsSessionTaskQueryParamsConfirmationEvent,
  type WsSessionTaskWithParametersConfirmationEvent,
} from '@cloudbeaver/core-sdk';
import { isArraysEqual, uuid } from '@cloudbeaver/core-utils';
import {
  type CreateDatabaseDataActions,
  DatabaseDataFeature,
  DocumentEditAction,
  type IDatabaseDataOptions,
  type IDatabaseResultSet,
  type IRequestInfo,
  type IResultSetBlobValue,
  ResultSetDataSource,
  ResultSetEditAction,
} from '@cloudbeaver/plugin-data-viewer';
import { DialogueStateResult, type CommonDialogService } from '@cloudbeaver/core-dialogs';
import { ConfirmationDialog } from '@cloudbeaver/core-blocks';

export interface IDataQueryOptions extends IDatabaseDataOptions {
  query: string;
}

export type CreateQueryDataActions<TOptions extends IDataQueryOptions = IDataQueryOptions> = CreateDatabaseDataActions<TOptions, IDatabaseResultSet>;

export interface IQueryRequestInfo extends IRequestInfo {
  query: string;
}

export class QueryDataSource<TOptions extends IDataQueryOptions = IDataQueryOptions> extends ResultSetDataSource<TOptions> {
  private _currentTask: ITask<SqlExecuteInfo> | null = null;
  override requestInfo: IQueryRequestInfo;

  get currentTask(): ITask<SqlExecuteInfo> | null {
    return this._currentTask;
  }

  set currentTask(task: ITask<SqlExecuteInfo> | null) {
    this._currentTask = task;
    this.taskStatusChanged();
  }

  protected override get taskForStatus(): ITask<SqlExecuteInfo> | null {
    return this.currentTask;
  }

  private previousQueryParameters: Record<string, any> | null;
  private currentQueryParameters: Record<string, any> | null;
  private currentQueryExecution: {
    task: AsyncTask;
    context: IConnectionExecutionContextInfo;
    isCurrent: () => boolean;
  } | null;
  private queryParamsEventHandler: IExecutorHandler<IBaseAsyncTaskEvent, any>;
  constructor(
    override readonly serviceProvider: IServiceProvider,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
    graphQLService: GraphQLService,
    asyncTaskInfoService: AsyncTaskInfoService,
    createActions?: CreateQueryDataActions<TOptions>,
  ) {
    super(serviceProvider, graphQLService, asyncTaskInfoService, createActions);

    this.previousQueryParameters = null;
    this.currentQueryParameters = null;
    this.requestInfo = {
      originalQuery: '',
      fullQuery: '',
      requestDuration: 0,
      requestMessage: '',
      requestFilter: '',
      source: null,
      query: '',
    };

    this.currentQueryExecution = null;
    this.setFeature(DatabaseDataFeature.QueryResult);

    this.handleQueryParamsEvent = this.handleQueryParamsEvent.bind(this);
    this.queryParamsEventHandler = executorHandlerFilter(
      event => event.id === ServerEventId.CbSessionTaskQueryParamsConfirmationRequest && event.taskId === this.currentQueryExecution?.task.info?.id,
      this.handleQueryParamsEvent,
    );

    asyncTaskInfoService.onExecuteEvent.addHandler(this.queryParamsEventHandler);

    if (!this.taskStatusObservation) {
      makeObservable<this, '_currentTask'>(this, {
        _currentTask: observable.ref,
      });
    }
  }

  override isDisabled(resultIndex?: number): boolean {
    return super.isDisabled(resultIndex) || !this.executionContext?.context;
  }

  override async cancel(): Promise<void> {
    const task = this.currentTask;
    await super.cancel();
    await task?.cancel();
  }

  override refreshData(): Promise<void> {
    this.resetQueryParameters();
    return super.refreshData();
  }

  async save(prevResults: IDatabaseResultSet[], admitPublication?: (isCurrent: () => boolean) => void): Promise<IDatabaseResultSet[]> {
    const executionContext = this.executionContext;
    const executionContextInfo = executionContext?.context;
    const query = this.options?.query;
    const isCurrent = this.captureContext(executionContext);
    let saved = false;

    admitPublication?.(() => saved && isCurrent());

    try {
      for (const result of prevResults) {
        if (result.id === null) {
          continue;
        }

        const resultsId = this.getResultId(result, executionContext);
        const isResultCurrent = () => isCurrent() && this.results.includes(result) && this.getResultId(result, executionContext) === resultsId;

        if (!executionContext || !executionContextInfo || resultsId === undefined || !isResultCurrent()) {
          throw new Error('The result is no longer current');
        }

        const projectId = executionContextInfo.projectId;
        const connectionId = executionContextInfo.connectionId;
        const contextId = executionContextInfo.id;

        const updateVariables: AsyncUpdateResultsDataBatchMutationVariables = {
          projectId,
          connectionId,
          contextId,
          resultsId,
        };

        let editor: ResultSetEditAction | DocumentEditAction | undefined;

        if (result.dataFormat === ResultDataFormat.Resultset) {
          editor = this.actions.get(result, ResultSetEditAction);
        } else if (result.dataFormat === ResultDataFormat.Document) {
          editor = this.actions.get(result, DocumentEditAction);
        }

        if (!editor?.isEdited()) {
          continue;
        }

        const activeEditor = editor;
        const isEditorCurrent = () => isResultCurrent() && activeEditor.result === result;

        if (!isEditorCurrent()) {
          throw new Error('The result is no longer current');
        }

        this.assertSaveNotEntered(activeEditor);

        let blobs: IResultSetBlobValue[] = [];

        if (editor instanceof ResultSetEditAction) {
          blobs = editor.getBlobsToUpload();
        }

        for (const blob of blobs) {
          if (!isEditorCurrent()) {
            throw new Error('The result is no longer current');
          }

          const fileId = uuid();
          await this.graphQLService.sdk.uploadBlobResultSet(fileId, blob.blob!);

          if (!isEditorCurrent()) {
            throw new Error('The result is no longer current');
          }

          blob.fileId = fileId;
        }

        activeEditor.fillBatch(updateVariables);

        const task = this.asyncTaskInfoService.create(async () => {
          if (!isEditorCurrent()) {
            throw new Error('The result is no longer current');
          }

          this.markSaveEntered(activeEditor);
          const { taskInfo } = await this.graphQLService.sdk.asyncUpdateResultsDataBatch(updateVariables);

          return taskInfo;
        });

        const response = await this.runResultTask(executionContext, task);

        if (!isEditorCurrent()) {
          return prevResults;
        }

        const responseResult = response.results.find(newResult => newResult.resultSet?.id === resultsId)?.resultSet;

        if (!responseResult) {
          throw new Error('The save did not return the updated result');
        }

        activeEditor.applyUpdate(resultsId, responseResult.rowsWithMetaData?.map(r => r.data) || []);
        this.markSaveApplied(activeEditor);
        saved = true;

        if (!isEditorCurrent()) {
          return prevResults;
        }

        this.requestInfo = {
          ...this.requestInfo,
          requestDuration: response.duration,
          requestMessage: 'plugin_data_viewer_result_set_save_success',
          source: query ?? null,
        };
      }

      if (saved && isCurrent()) {
        this.clearError();
      }
    } catch (exception: any) {
      if (isCurrent()) {
        this.error = exception;
      }

      throw exception;
    }

    return prevResults;
  }

  override setOptions(options: TOptions): this {
    if (this.options?.query !== options.query) {
      this.resetQueryParameters();
    }

    return super.setOptions(options);
  }

  override setExecutionContext(context: IConnectionExecutionContext | null): this {
    if (context !== this.executionContext) {
      this.invalidateSelection();
      this.prevOptions = null;
    }

    return super.setExecutionContext(context);
  }

  async request(
    prevResults: IDatabaseResultSet[],
    admitPublication?: (isCurrent: () => boolean, apply?: () => void) => void,
  ): Promise<IDatabaseResultSet[]> {
    const options = toJS(this.options);
    const executionContext = this.executionContext;
    const context = executionContext?.context;
    const executionContextInfo = context && { ...context };
    const isCurrent = this.captureContext(executionContext, executionContextInfo);

    admitPublication?.(isCurrent);

    if (!options || !executionContext || !executionContextInfo) {
      return prevResults;
    }

    const limit = this.count;
    const offset = this.offset;
    const dataFormat = this.dataFormat;
    const sameQuery = this.requestInfo.query === options.query;
    const firstResultId = sameQuery ? this.getPreviousResultId(prevResults, executionContextInfo, executionContext) : undefined;
    const execute = this.prepareQueryExecution(executionContextInfo, options, firstResultId, limit, { offset, dataFormat });

    const task = this.asyncTaskInfoService.create(() => {
      if (
        !isCurrent() ||
        (firstResultId !== undefined && this.getPreviousResultId(prevResults, executionContextInfo, executionContext) !== firstResultId)
      ) {
        throw new Error('The query request is no longer current');
      }

      return execute();
    });

    const execution = { task, context: executionContextInfo, isCurrent };
    this.currentQueryExecution = execution;

    try {
      let results = prevResults;
      const response = await this.runResultTask(
        executionContext,
        task,
        output => {
          if (!output.results) {
            return;
          }

          this.retireReusedResultHandles(
            executionContext,
            output.results.map(result => result.resultSet?.id),
          );

          if (isCurrent()) {
            results = this.transformResults(executionContextInfo, output.results, limit).map(result => this.ownResult(result, executionContext));
          }
        },
        firstResultId,
      );

      if (!isCurrent()) {
        return prevResults;
      }

      const apply = () => {
        this.requestInfo = {
          originalQuery: response.originalQuery || '',
          fullQuery: response.fullQuery || options.query,
          requestDuration: response.duration || 0,
          requestMessage: response.statusMessage || '',
          requestFilter: response.filterText || '',
          source: options.query || null,
          query: options.query,
        };

        this.clearError();
      };

      if (admitPublication) {
        admitPublication(isCurrent, apply);
      } else {
        apply();
      }

      return results;
    } catch (exception: any) {
      if (isCurrent()) {
        this.error = exception;
      }

      throw exception;
    } finally {
      if (this.currentQueryExecution === execution) {
        this.currentQueryExecution = null;
      }
    }
  }

  resetQueryParameters(): void {
    this.previousQueryParameters = this.currentQueryParameters || this.previousQueryParameters;
    this.currentQueryParameters = null;
  }

  protected prepareQueryExecution(
    executionContextInfo: IConnectionExecutionContextInfo,
    options: TOptions,
    firstResultId: string | undefined,
    limit: number,
    paging: { offset: number; dataFormat: ResultDataFormat },
  ): () => Promise<AsyncTaskInfo> {
    return () => {
      if (this.executeQuery !== QueryDataSource.prototype.executeQuery && (this.offset !== paging.offset || this.dataFormat !== paging.dataFormat)) {
        throw new Error('The query request is no longer current');
      }

      return this.executeQuery(executionContextInfo, options, firstResultId, limit, paging);
    };
  }

  protected async executeQuery(
    executionContextInfo: IConnectionExecutionContextInfo,
    options: TOptions,
    firstResultId: string | undefined,
    limit: number,
    { offset, dataFormat } = { offset: this.offset, dataFormat: this.dataFormat },
  ): Promise<AsyncTaskInfo> {
    const { taskInfo } = await this.graphQLService.sdk.asyncSqlExecuteQuery({
      projectId: executionContextInfo.projectId,
      connectionId: executionContextInfo.connectionId,
      contextId: executionContextInfo.id,
      query: options.query,
      resultId: firstResultId,
      filter: {
        offset,
        limit,
        constraints: options.constraints,
        where: options.whereFilter || undefined,
        anyConstraint: options.anyConstraint,
      },
      dataFormat,
      readLogs: options.readLogs,
      isInteractive: true,
    });

    return taskInfo;
  }

  override async dispose(): Promise<void> {
    try {
      await super.dispose();
    } finally {
      this.asyncTaskInfoService.onExecuteEvent.removeHandler(this.queryParamsEventHandler);
    }
  }

  private async handleQueryParamsEvent(event: IBaseAsyncTaskEvent, context: IExecutionContextProvider<IBaseAsyncTaskEvent>) {
    const admission = context.getContext(taskEventAdmissionContext);
    const execution = this.currentQueryExecution;

    if (!admission || !execution || execution.task !== admission.task) {
      return;
    }

    const isCurrent = () => admission.isCurrent() && this.currentQueryExecution === execution && execution.isCurrent();

    if (!isCurrent()) {
      if (admission.isCurrent()) {
        await admission.task.cancelAsync();
      }

      return;
    }

    const queryParamsEvent = event as WsSessionTaskQueryParamsConfirmationEvent;
    const parameterValues = new Map<string, string | null | undefined>();

    for (const parameter of queryParamsEvent.parameters) {
      if (!parameter?.name || parameterValues.has(parameter.name)) {
        continue;
      }

      parameterValues.set(parameter.name, parameter.value);
    }

    const paramNames = Array.from(parameterValues.keys());
    const canUseQueryParameters = this.currentQueryParameters && isArraysEqual(Object.keys(this.currentQueryParameters), paramNames);

    if (!canUseQueryParameters) {
      const { renderQueryParamsForConfirmation } = await import('./renderQueryParamsForConfirmation.js');

      if (!isCurrent()) {
        if (admission.isCurrent()) {
          await admission.task.cancelAsync();
        }

        return;
      }

      const parametersState = observable(
        Object.fromEntries(paramNames.map(name => [name, this.previousQueryParameters?.[name] ?? parameterValues.get(name) ?? ''])),
      );

      const connectionKey = createConnectionParam(execution.context.projectId, execution.context.connectionId);

      // TODO: this UI thing should be moved outside of the `plugin-sql-editor` package to use sql editor component for preview
      //       it is partially fixed, but still this UI code should be somewhere else
      const dialogPromise = this.commonDialogService.open(ConfirmationDialog, {
        title: queryParamsEvent.title,
        message: queryParamsEvent.message,
        size: 'large',
        noOverflow: true,
        children: () => renderQueryParamsForConfirmation(connectionKey, parametersState, queryParamsEvent.query, paramNames),
      });

      const { status } = await dialogPromise;

      if (!isCurrent()) {
        if (admission.isCurrent()) {
          await admission.task.cancelAsync();
        }

        return;
      }

      if (status === DialogueStateResult.Resolved) {
        this.currentQueryParameters = { ...parametersState };
      }
    }

    if (this.currentQueryParameters) {
      this.asyncTaskInfoEventHandler.emitReply<WsSessionTaskWithParametersConfirmationEvent>(
        {
          id: ClientEventId.CbClientSessionTaskWithParametersConfirmation,
          taskId: queryParamsEvent.taskId,
          parameters: this.currentQueryParameters,
        },
        isCurrent,
      );
    } else if (isCurrent()) {
      await admission.task.cancelAsync();
    }
  }

  private captureContext(executionContext: IConnectionExecutionContext | null, info = executionContext?.context): () => boolean {
    const isCurrentModel = this.captureModelGeneration();

    return () => {
      const context = executionContext?.context;
      return (
        isCurrentModel() &&
        this.executionContext === executionContext &&
        context !== undefined &&
        context.id === info?.id &&
        context.projectId === info.projectId &&
        context.connectionId === info.connectionId &&
        context.defaultCatalog === info.defaultCatalog &&
        context.defaultSchema === info.defaultSchema
      );
    };
  }

  private runResultTask(
    executionContext: IConnectionExecutionContext,
    task: AsyncTask,
    receive?: (response: SqlExecuteInfo) => void,
    reusedId?: string,
  ): ITask<SqlExecuteInfo> {
    try {
      const scheduled = executionContext.run(
        () =>
          this.readProducedResults(executionContext, reusedId, async accept => {
            const info = await this.asyncTaskInfoService.run(task);

            if (!executionContext.context) {
              throw new Error('The execution context is no longer admitted');
            }

            const { result } = await this.graphQLService.sdk.getSqlExecuteTaskResults({ taskId: info.id });

            if (receive && accept()) {
              receive(result);
            }

            return result;
          }),
        () => this.asyncTaskInfoService.cancel(task.id),
        () => this.asyncTaskInfoService.remove(task.id),
      );

      this.currentTask = scheduled;

      return scheduled;
    } catch (exception) {
      this.asyncTaskInfoService.releaseSettled(task);
      throw exception;
    }
  }

  private transformResults(executionContextInfo: IConnectionExecutionContextInfo, results: SqlQueryResults[], limit: number): IDatabaseResultSet[] {
    return results.map<IDatabaseResultSet>((result, index) => ({
      id: result.resultSet?.id || null,
      uniqueResultId: `${executionContextInfo.connectionId}_${executionContextInfo.id}_${result.dataFormat}_${index}`,
      projectId: executionContextInfo.projectId,
      connectionId: executionContextInfo.connectionId,
      contextId: executionContextInfo.id,
      dataFormat: result.dataFormat!,
      updateRowCount: result.updateRowCount || 0,
      loadedFully: (result.resultSet?.rowsWithMetaData?.length || 0) < limit,
      count: result.resultSet?.rowsWithMetaData?.length || 0,
      totalCount: null,
      // allays returns false
      // || !result.resultSet?.hasMoreData,
      data: result.resultSet,
    }));
  }
}
