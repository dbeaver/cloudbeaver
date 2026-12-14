/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable, toJS } from 'mobx';

import { createConnectionParam, type IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { executorHandlerFilter, type IExecutorHandler, type ITask } from '@cloudbeaver/core-executor';
import {
  type AsyncTask,
  AsyncTaskInfoEventHandler,
  AsyncTaskInfoService,
  ClientEventId,
  ServerEventId,
  type IBaseAsyncTaskEvent,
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

export interface IQueryRequestInfo extends IRequestInfo {
  query: string;
}

export class QueryDataSource<TOptions extends IDataQueryOptions = IDataQueryOptions> extends ResultSetDataSource<TOptions> {
  currentTask: ITask<SqlExecuteInfo> | null;
  override requestInfo: IQueryRequestInfo;

  override get canCancel(): boolean {
    return !this.stopRequested && !!this.currentTask?.cancellable;
  }

  override get cancelled(): boolean {
    return this.queryStop === 'cancelled' || !!this.activeQuery?.serverTask.cancelled || !!this.currentTask?.cancelled;
  }

  get stopRequested(): boolean {
    return this.queryStop !== null || this.cancelled;
  }

  get isQueryRunning(): boolean {
    return this.activeQuery !== null;
  }

  private previousQueryParameters: Record<string, any> | null;
  private currentQueryParameters: Record<string, any> | null;
  private activeQuery: { serverTask: AsyncTask; result: ITask<SqlExecuteInfo | null> } | null = null;
  private queryStop: 'requested' | 'cancelled' | null = null;
  private lastSuccessfulRequest: { options: TOptions; parameters: Record<string, any> | null; offset: number; count: number } | null = null;
  private queryParamsEventHandler: IExecutorHandler<IBaseAsyncTaskEvent, any>;
  constructor(
    override readonly serviceProvider: IServiceProvider,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
    graphQLService: GraphQLService,
    asyncTaskInfoService: AsyncTaskInfoService,
  ) {
    super(serviceProvider, graphQLService, asyncTaskInfoService);

    this.previousQueryParameters = null;
    this.currentQueryParameters = null;
    this.currentTask = null;
    this.requestInfo = {
      originalQuery: '',
      fullQuery: '',
      requestDuration: 0,
      requestMessage: '',
      requestFilter: '',
      source: null,
      query: '',
    };

    this.setFeature(DatabaseDataFeature.QueryResult);

    this.handleQueryParamsEvent = this.handleQueryParamsEvent.bind(this);
    this.queryParamsEventHandler = executorHandlerFilter(
      event => event.id === ServerEventId.CbSessionTaskQueryParamsConfirmationRequest && event.taskId === this.activeQuery?.serverTask.info?.id,
      this.handleQueryParamsEvent,
    );

    asyncTaskInfoService.onExecuteEvent.addHandler(this.queryParamsEventHandler);

    makeObservable<this, 'activeQuery' | 'queryStop'>(this, {
      activeQuery: observable.ref,
      queryStop: observable,
      currentTask: observable.ref,
    });
  }

  override isDisabled(resultIndex?: number): boolean {
    return super.isDisabled(resultIndex) || !this.executionContext?.context;
  }

  override async cancel(): Promise<void> {
    const query = this.activeQuery;
    const task = this.currentTask;
    await super.cancel();

    if (!query) {
      await task?.cancel();
    } else if (query === this.activeQuery) {
      await this.cancelQuery();
    }
  }

  async cancelQueryAndWait(): Promise<void> {
    const query = this.activeQuery;

    if (query) {
      await this.cancelQuery();
      await query.result;
    }
  }

  private async cancelQuery(): Promise<void> {
    const query = this.activeQuery;

    if (!query) {
      return;
    }

    const { serverTask } = query;

    if (!serverTask.info) {
      if (!serverTask.pending) {
        // The query is still queued locally.
        await query.result.cancel();
        return;
      }

      // Wait for the server id so a failed cancellation can be retried.
      await serverTask.run();
    }

    if (serverTask.pending) {
      await serverTask.cancelAsync();
    } else if (this.activeQuery === query) {
      // SQL has finished. Stop the script after the result arrives.
      this.queryStop = 'requested';
    }
  }

  override refreshData(): Promise<void> {
    this.resetQueryParameters();
    return super.refreshData();
  }

  async save(prevResults: IDatabaseResultSet[]): Promise<IDatabaseResultSet[]> {
    const executionContext = this.executionContext;

    if (!this.options || !executionContext?.context) {
      return prevResults;
    }

    try {
      for (const result of prevResults) {
        if (result.id === null) {
          continue;
        }

        const executionContextInfo = executionContext.context;
        const projectId = this.options.connectionKey.projectId;
        const connectionId = this.options.connectionKey.connectionId;
        const contextId = executionContextInfo.id;
        const resultsId = result.id;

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

        let blobs: IResultSetBlobValue[] = [];

        if (editor instanceof ResultSetEditAction) {
          blobs = editor.getBlobsToUpload();
        }

        for (const blob of blobs) {
          const fileId = uuid();
          await this.graphQLService.sdk.uploadBlobResultSet(fileId, blob.blob!);
          blob.fileId = fileId;
        }

        if (editor) {
          editor.fillBatch(updateVariables);
        }

        const task = this.asyncTaskInfoService.create(async () => {
          const { taskInfo } = await this.graphQLService.sdk.asyncUpdateResultsDataBatch(updateVariables);
          return taskInfo;
        });

        this.queryStop = null;
        this.currentTask = executionContext.run(
          async () => {
            const info = await this.asyncTaskInfoService.run(task);
            const { result } = await this.graphQLService.sdk.getSqlExecuteTaskResults({ taskId: info.id });

            return result;
          },
          () => this.asyncTaskInfoService.cancel(task.id),
          () => this.asyncTaskInfoService.remove(task.id),
        );

        const response = await this.currentTask;

        if (editor) {
          const responseResult = this.transformResults(executionContextInfo, response.results, 0).find(newResult => newResult.id === result.id);

          if (responseResult) {
            editor.applyUpdate(responseResult.id, responseResult.data?.rowsWithMetaData?.map(r => r.data) || []);
          }
        }

        this.requestInfo = {
          ...this.requestInfo,
          requestDuration: response.duration,
          requestMessage: 'plugin_data_viewer_result_set_save_success',
          source: this.options.query,
        };
      }

      this.clearError();
    } catch (exception: any) {
      this.error = exception;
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

  async request(prevResults: IDatabaseResultSet[]): Promise<IDatabaseResultSet[]> {
    const options = this.options;
    const executionContext = this.executionContext;
    const executionContextInfo = this.executionContext?.context;

    if (!options || !executionContext || !executionContextInfo) {
      return prevResults;
    }

    const limit = this.count;

    let firstResultId: string | undefined;

    if (this.requestInfo.query === this.options?.query) {
      firstResultId = this.getPreviousResultId(prevResults, executionContextInfo);
    }

    const task = this.asyncTaskInfoService.create(() => this.executeQuery(executionContextInfo, options, firstResultId, limit));
    this.queryStop = null;
    const scheduled = executionContext.run(
      async () => {
        const info = await this.asyncTaskInfoService.run(task);
        const { result } = await this.graphQLService.sdk.getSqlExecuteTaskResults({ taskId: info.id });

        return result;
      },
      () => (task.pending ? task.cancelAsync() : undefined),
      () => this.asyncTaskInfoService.remove(task.id),
    );

    this.currentTask = scheduled;
    const result = scheduled.catch(error => {
      if (scheduled.cancelled && !task.info && !task.pending) {
        return null;
      }

      throw error;
    });

    this.activeQuery = { serverTask: task, result };

    try {
      const response = await result;

      if (!response || (task.cancelled && !response.results.length)) {
        this.queryStop = 'cancelled';

        // Refresh must use the query and filters that produced the retained rows.
        if (this.lastSuccessfulRequest) {
          const { options, parameters, offset, count } = this.lastSuccessfulRequest;
          this.prevOptions = options;
          super.setOptions(toJS(options));
          this.setSlice(offset, count);
          this.currentQueryParameters = parameters;
        }

        return prevResults;
      }

      if (task.cancelled) {
        this.queryStop = 'requested';
      }

      const results = this.innerGetResults(executionContextInfo, response, limit);
      this.clearError();

      if (!results) {
        return prevResults;
      }

      this.lastSuccessfulRequest = {
        options: this.prevOptions ?? options,
        parameters: this.currentQueryParameters,
        offset: this.offset,
        count: limit,
      };

      return results;
    } catch (exception: any) {
      this.error = exception;
      throw exception;
    } finally {
      if (this.activeQuery?.serverTask === task) {
        this.activeQuery = null;
      }
    }
  }

  resetQueryParameters(): void {
    this.previousQueryParameters = this.currentQueryParameters || this.previousQueryParameters;
    this.currentQueryParameters = null;
  }

  protected async executeQuery(
    executionContextInfo: IConnectionExecutionContextInfo,
    options: TOptions,
    firstResultId: string | undefined,
    limit: number,
  ): Promise<AsyncTaskInfo> {
    const { taskInfo } = await this.graphQLService.sdk.asyncSqlExecuteQuery({
      projectId: executionContextInfo.projectId,
      connectionId: executionContextInfo.connectionId,
      contextId: executionContextInfo.id,
      query: options.query,
      resultId: firstResultId,
      filter: {
        offset: this.offset,
        limit,
        constraints: options.constraints,
        where: options.whereFilter || undefined,
        anyConstraint: options.anyConstraint,
      },
      dataFormat: this.dataFormat,
      readLogs: options.readLogs,
      isInteractive: true,
    });

    return taskInfo;
  }

  override async dispose(): Promise<void> {
    await super.dispose();
    this.asyncTaskInfoService.onExecuteEvent.removeHandler(this.queryParamsEventHandler);
  }

  private async handleQueryParamsEvent(event: IBaseAsyncTaskEvent) {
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
      const parametersState = observable(
        Object.fromEntries(paramNames.map(name => [name, this.previousQueryParameters?.[name] ?? parameterValues.get(name) ?? ''])),
      );

      const connectionKey = this.executionContext?.context
        ? createConnectionParam(this.executionContext.context.projectId, this.executionContext.context.connectionId)
        : null;

      const isCurrentQuery = () => event.taskId === this.activeQuery?.serverTask.info?.id && !this.stopRequested;
      const { renderQueryParamsForConfirmation } = await import('./renderQueryParamsForConfirmation.js');

      if (!isCurrentQuery()) {
        return;
      }

      const dialogPromise = this.commonDialogService.open(ConfirmationDialog, {
        title: queryParamsEvent.title,
        message: queryParamsEvent.message,
        size: 'large',
        noOverflow: true,
        children: () => renderQueryParamsForConfirmation(connectionKey, parametersState, queryParamsEvent.query, paramNames),
      });

      const { status } = await dialogPromise;

      if (!isCurrentQuery()) {
        return;
      }

      if (status === DialogueStateResult.Resolved) {
        this.currentQueryParameters = { ...parametersState };
      }
    }

    if (this.currentQueryParameters) {
      this.asyncTaskInfoEventHandler.emit<WsSessionTaskWithParametersConfirmationEvent>({
        id: ClientEventId.CbClientSessionTaskWithParametersConfirmation,
        taskId: queryParamsEvent.taskId,
        parameters: this.currentQueryParameters,
      });
    } else {
      await this.cancelQuery();
    }
  }

  private innerGetResults(
    executionContextInfo: IConnectionExecutionContextInfo,
    response: SqlExecuteInfo,
    limit: number,
  ): IDatabaseResultSet[] | null {
    this.requestInfo = {
      originalQuery: response.originalQuery || '',
      fullQuery: response.fullQuery || this.options?.query || '',
      requestDuration: response.duration || 0,
      requestMessage: response.statusMessage || '',
      requestFilter: response.filterText || '',
      source: this.options?.query || null,
      query: this.options?.query || '',
    };

    if (!response.results) {
      return null;
    }

    return this.transformResults(executionContextInfo, response.results, limit);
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
