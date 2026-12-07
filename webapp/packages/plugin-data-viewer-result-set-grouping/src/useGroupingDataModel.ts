/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';
import { useEffect, useLayoutEffect, useRef } from 'react';

import { useObjectRef } from '@cloudbeaver/core-blocks';
import { createConnectionParam, useConnectionExactRead } from '@cloudbeaver/core-connections';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import {
  DatabaseDataAccessMode,
  DatabaseDataModel,
  type DataViewerSettingsService,
  type IDatabaseDataModel,
  type ResultSetDataSource,
  type TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import type { GroupingDataSource } from './GroupingDataSource.js';
import type { CreateGroupingDataSource } from './GroupingDataSourceFactory.js';
import type { IDVResultSetGroupingPresentationState } from './IDVResultSetGroupingPresentationState.js';

export interface IGroupingDataModel {
  model: IDatabaseDataModel<GroupingDataSource>;
}

export interface IGroupingModelDependencies {
  readonly createDataSource: CreateGroupingDataSource;
  readonly tableViewerStorageService: Pick<TableViewerStorageService, 'has' | 'get' | 'add' | 'remove'>;
  readonly dataViewerSettingsService: Pick<DataViewerSettingsService, 'getDefaultRowsCount'>;
}

export function useGroupingDataModel(
  sourceModel: IDatabaseDataModel<ResultSetDataSource>,
  sourceResultIndex: number,
  state: IDVResultSetGroupingPresentationState,
  { createDataSource, tableViewerStorageService, dataViewerSettingsService }: IGroupingModelDependencies,
): IGroupingDataModel {
  const executionContext = sourceModel.source.executionContext;
  const contextInfo = executionContext?.context;
  const contextId = contextInfo?.id;
  const connectionKey = contextInfo ? createConnectionParam(contextInfo.projectId, contextInfo.connectionId) : null;

  const { connection: connectionInfo, ready } = useConnectionExactRead(connectionKey);
  const projectId = connectionKey?.projectId;
  const connectionId = connectionKey?.connectionId;
  const supportedFormats = connectionInfo?.supportedDataFormats;

  const model = useObjectRef(
    () => {
      if (tableViewerStorageService.has(state.modelId)) {
        const model = tableViewerStorageService.get(state.modelId) as IDatabaseDataModel<GroupingDataSource>;
        return {
          source: model.source,
          model,
          dispose() {
            this.model.dispose();
            tableViewerStorageService.remove(state.modelId);
          },
        };
      }

      const source = createDataSource();

      source.setKeepExecutionContextOnDispose(true);
      const model = tableViewerStorageService.add(new DatabaseDataModel(source));
      Object.assign(state, { modelId: model.id });

      model.setAccess(DatabaseDataAccessMode.Readonly).setCountGain(dataViewerSettingsService.getDefaultRowsCount()).setSlice(0);

      return {
        source,
        model,
        dispose() {
          this.model.dispose();
          tableViewerStorageService.remove(this.model.id);
        },
      };
    },
    false,
    ['dispose'],
  );

  const { model: groupingModel, source: groupingSource, dispose } = model;

  const prevStateRef = useRef({
    ...state.getQuerySnapshot(),
    sourceResultId: sourceModel.source.getResult(sourceResultIndex)?.id,
  });

  useEffect(() => {
    sourceModel.onDispose.addHandler(dispose);
    return () => {
      sourceModel.onDispose.removeHandler(dispose);
    };
  }, [dispose, sourceModel]);

  useLayoutEffect(() => {
    if (connectionId !== undefined && !ready) {
      return;
    }

    const source = sourceModel.source;
    let active = true;
    let queued = false;
    let lastObserved: typeof prevStateRef.current | undefined;

    function synchronize() {
      const context = source.executionContext?.context;

      if (
        source.executionContext !== executionContext ||
        context?.id !== contextId ||
        context?.projectId !== projectId ||
        context?.connectionId !== connectionId
      ) {
        return;
      }

      const { columns, functions, showDuplicatesOnly } = state.getQuerySnapshot();
      const sourceResultId = source.getResult(sourceResultIndex)?.id;
      const next = { columns, functions, sourceResultId, showDuplicatesOnly };

      if (lastObserved && isObjectsEqual(lastObserved, next)) {
        return;
      }

      lastObserved = next;
      const prevState = prevStateRef.current;

      if (
        columns === prevState.columns &&
        functions === prevState.functions &&
        (sourceResultId ?? null) === (prevState.sourceResultId ?? null) &&
        showDuplicatesOnly === prevState.showDuplicatesOnly
      ) {
        if (executionContext && groupingSource.executionContext === executionContext && supportedFormats) {
          groupingSource.setSupportedDataFormats(supportedFormats);
        }

        return;
      }

      prevStateRef.current = next;

      if (columns.length !== 0 && functions.length !== 0 && sourceResultId) {
        groupingSource.setExecutionContext(executionContext).setSupportedDataFormats(supportedFormats ?? []);

        if (context) {
          const connectionKey = createConnectionParam(context.projectId, context.connectionId);

          groupingModel
            .setCountGain(dataViewerSettingsService.getDefaultRowsCount())
            .setSlice(0)
            .source.setOptions({
              query: '',
              columns: [...columns],
              functions: [...functions],
              showDuplicatesOnly,
              sourceResultId,
              connectionKey,
              constraints: [],
              whereFilter: '',
            })
            .resetData();
        }
      } else {
        groupingModel
          .setCountGain(dataViewerSettingsService.getDefaultRowsCount())
          .setSlice(0)
          .source.setExecutionContext(null)
          .setSupportedDataFormats([])
          .clearError()
          .setResults([]);
      }
    }

    function scheduleSynchronization() {
      if (!active || queued) {
        return;
      }

      queued = true;
      // The result executor runs before publication. Read the committed result, and batch edits from one dialog submit.
      queueMicrotask(() => {
        queued = false;

        if (active) {
          try {
            runInAction(synchronize);
          } catch (error) {
            console.error(error);
          }
        }
      });
    }

    const unsubscribe = state.subscribeQuery(scheduleSynchronization);
    source.onResultsUpdate.addPostHandler(scheduleSynchronization);
    sourceModel.onDispose.addHandler(stop);
    groupingModel.onDispose.addHandler(stop);
    scheduleSynchronization();

    function stop() {
      if (!active) {
        return;
      }

      active = false;
      unsubscribe();
      source.onResultsUpdate.removePostHandler(scheduleSynchronization);
      sourceModel.onDispose.removeHandler(stop);
      groupingModel.onDispose.removeHandler(stop);
    }

    return stop;
  }, [
    connectionId,
    contextId,
    dataViewerSettingsService,
    executionContext,
    groupingModel,
    groupingSource,
    projectId,
    ready,
    sourceModel,
    sourceResultIndex,
    state,
    supportedFormats,
  ]);

  return model;
}
