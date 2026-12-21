/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable, observable, toJS } from 'mobx';

import type { ConnectionExecutionContextService, IConnectionExecutionContext, IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import type { ITask } from '@cloudbeaver/core-executor';
import type { AsyncTask, AsyncTaskInfoService } from '@cloudbeaver/core-root';
import {
  GraphQLService,
  ResultDataFormat,
  type SqlExecuteInfo,
  type SqlQueryResults,
  type AsyncUpdateResultsDataBatchMutationVariables,
} from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';

import { DocumentEditAction } from './DatabaseDataModel/Actions/Document/DocumentEditAction.js';
import type { IResultSetBlobValue } from './DatabaseDataModel/Actions/ResultSet/IResultSetBlobValue.js';
import { ResultSetEditAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetEditAction.js';
import type { CreateDatabaseDataActions } from './DatabaseDataModel/IDatabaseDataActions.js';
import type { IDatabaseDataOptions } from './DatabaseDataModel/IDatabaseDataOptions.js';
import type { IDatabaseResultSet } from './DatabaseDataModel/IDatabaseResultSet.js';
import { ResultSetDataSource } from './ResultSet/ResultSetDataSource.js';
import { DatabaseDataFeature } from './DatabaseDataModel/IDatabaseDataSource.js';

export interface IDataContainerOptions extends IDatabaseDataOptions {
  containerNodePath: string;
}

const requestSnapshot = Symbol('requestSnapshot');
type RequestContextInfo = IConnectionExecutionContextInfo & {
  readonly [requestSnapshot]?: {
    options: IDataContainerOptions;
    offset: number;
    limit: number;
    dataFormat: ResultDataFormat;
    resultId: string | undefined;
    assertCurrent: () => void;
  };
};

export class ContainerDataSource<TOptions extends IDataContainerOptions = IDataContainerOptions> extends ResultSetDataSource<TOptions> {
  private _currentTask: ITask<SqlExecuteInfo> | null = null;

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

  constructor(
    serviceProvider: IServiceProvider | undefined,
    graphQLService: GraphQLService,
    asyncTaskInfoService: AsyncTaskInfoService,
    protected connectionExecutionContextService: ConnectionExecutionContextService,
    createActions?: CreateDatabaseDataActions<TOptions, IDatabaseResultSet>,
  ) {
    super(serviceProvider, graphQLService, asyncTaskInfoService, createActions);

    this.executionContext = null;
    this.setFeature(DatabaseDataFeature.DataEditor);

    if (!this.taskStatusObservation) {
      makeObservable<this, '_currentTask'>(this, {
        _currentTask: observable.ref,
        canCancel: computed,
      });
    }
  }

  override isOutdated(): boolean {
    return super.isOutdated() || !this.executionContext?.context;
  }

  override async cancel(): Promise<void> {
    const task = this.currentTask;
    await super.cancel();
    await task?.cancel();
  }

  async request(
    prevResults: IDatabaseResultSet[],
    admitPublication?: (isCurrent: () => boolean, apply?: () => void) => void,
  ): Promise<IDatabaseResultSet[]> {
    const options = toJS(this.options);
    const previousContext = this.executionContext;
    const isCurrentModel = this.captureModelGeneration();
    const limit = this.count;
    const offset = this.offset;
    const dataFormat = this.dataFormat;
    let isCurrent = () => isCurrentModel() && this.executionContext === previousContext;

    admitPublication?.(() => isCurrent());

    try {
      if (!options) {
        throw new Error('Options must be provided');
      }

      let executionContext = previousContext;

      if (!executionContext?.context) {
        const created = await this.connectionExecutionContextService.create(options.connectionKey, options.catalog, options.schema);

        if (!isCurrent()) {
          if (this.executionContext !== created) {
            await created.destroy();
          }

          return prevResults;
        }

        executionContext = created;
        this.applyExecutionContext(created);
      }

      const context = executionContext.context;

      if (!context) {
        throw new Error('Context must be provided');
      }

      isCurrent = this.captureContext(executionContext, isCurrentModel);
      const resultId = this.getPreviousResultId(prevResults, context, executionContext);
      const assertCurrent = () => {
        if (!isCurrent() || this.getPreviousResultId(prevResults, context, executionContext) !== resultId) {
          throw new Error('The container request is no longer current');
        }
      };

      const requestContext: RequestContextInfo = {
        ...context,
        [requestSnapshot]: { options, limit, offset, dataFormat, resultId, assertCurrent },
      };

      const task = await this.getRequestTask(prevResults, requestContext);

      try {
        assertCurrent();
      } catch (exception) {
        this.asyncTaskInfoService.releaseSettled(task);
        throw exception;
      }

      const producingContext = executionContext;
      let results = prevResults;
      const response = await this.runResultTask(
        producingContext,
        task,
        output => {
          this.retireReusedResultHandles(
            producingContext,
            output.results.map(result => result.resultSet?.id),
          );

          if (isCurrent()) {
            results = this.transformResults(context, output.results, limit).map(result => this.ownResult(result, producingContext));
          }
        },
        resultId,
      );

      if (!isCurrent()) {
        return prevResults;
      }

      const apply = () => {
        this.requestInfo = {
          originalQuery: response.originalQuery || '',
          fullQuery: response.fullQuery || '',
          requestDuration: response.duration || 0,
          requestMessage: response.statusMessage || '',
          requestFilter: response.filterText || '',
          source: null,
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
    }
  }

  async save(prevResults: IDatabaseResultSet[], admitPublication?: (isCurrent: () => boolean) => void): Promise<IDatabaseResultSet[]> {
    const executionContext = this.executionContext;
    const executionContextInfo = executionContext?.context;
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
          await this.graphQLService.sdk.uploadBlobResultSet(fileId, blob.blob);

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
          source: null,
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

  protected getConfig(prevResults: IDatabaseResultSet[], context: IConnectionExecutionContextInfo) {
    const snapshot = (context as RequestContextInfo)[requestSnapshot];
    snapshot?.assertCurrent();
    const options = snapshot?.options ?? this.options;

    if (!options) {
      throw new Error('Options must be provided');
    }

    const offset = snapshot?.offset ?? this.offset;
    const limit = snapshot?.limit ?? this.count;
    const resultId = snapshot ? snapshot.resultId : this.getPreviousResultId(prevResults, context);

    return {
      projectId: context.projectId,
      connectionId: context.connectionId,
      contextId: context.id,
      containerNodePath: options.containerNodePath,
      resultId,
      filter: {
        offset,
        limit,
        constraints: options.constraints,
        where: options.whereFilter || undefined,
        anyConstraint: options.anyConstraint,
        shouldUseDisjunctive: options.shouldUseDisjunctive,
      },
      dataFormat: snapshot?.dataFormat ?? this.dataFormat,
    };
  }

  protected async getRequestTask(prevResults: IDatabaseResultSet[], context: IConnectionExecutionContextInfo): Promise<AsyncTask> {
    const task = this.asyncTaskInfoService.create(async () => {
      const config = this.getConfig(prevResults, context);
      const { taskInfo } = await this.graphQLService.sdk.asyncReadDataFromContainer(config);

      return taskInfo;
    });

    return task;
  }

  override setExecutionContext(context: IConnectionExecutionContext | null): this {
    if (context !== this.executionContext) {
      this.invalidateSelection();
      this.prevOptions = null;
    }

    return this.applyExecutionContext(context);
  }

  private applyExecutionContext(context: IConnectionExecutionContext | null): this {
    const changed = context !== this.executionContext;
    super.setExecutionContext(context);

    if (changed) {
      for (const result of this.results) {
        result.id = null;
      }
    }

    return this;
  }

  private transformResults(executionContextInfo: IConnectionExecutionContextInfo, results: SqlQueryResults[], limit: number): IDatabaseResultSet[] {
    return results.map<IDatabaseResultSet>((result, index) => ({
      id: result.resultSet?.id || '0',
      uniqueResultId: `${executionContextInfo.connectionId}_${executionContextInfo.id}_${result.dataFormat}_${index}`,
      projectId: executionContextInfo.projectId,
      connectionId: executionContextInfo.connectionId,
      contextId: executionContextInfo.id,
      dataFormat: result.dataFormat!,
      updateRowCount: result.updateRowCount || 0,
      loadedFully: (result.resultSet?.rowsWithMetaData?.length || 0) < limit,
      count: result.resultSet?.rowsWithMetaData?.length || 0,
      totalCount: null,
      data: result.resultSet,
    }));
  }

  private captureContext(executionContext: IConnectionExecutionContext | null, isCurrentModel = this.captureModelGeneration()): () => boolean {
    const info = executionContext?.context;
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
}
