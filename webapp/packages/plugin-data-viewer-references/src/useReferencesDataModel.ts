/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { reaction } from 'mobx';
import { useEffect } from 'react';

import { isNotNullDefined } from '@dbeaver/js-helpers';
import { ConnectionInfoResource, createConnectionParam, useConnectionExactRead } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { SqlDataFilterConstraint, SqlReferenceColumnMapping } from '@cloudbeaver/core-sdk';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import {
  DataViewerSettingsService,
  GridViewAction,
  type IDatabaseDataModel,
  IDatabaseDataViewAction,
  type IGridRowKey,
  ResultSetDataAction,
  type ResultSetDataSource,
  type ResultSetReferencesAction,
  ResultSetSelectAction,
} from '@cloudbeaver/plugin-data-viewer';

import type { IDataViewerReferencesPresentationState } from './IDataViewerReferencesState.js';

export function useReferencesDataModel(
  sourceModel: IDatabaseDataModel<ResultSetDataSource>,
  sourceResultIndex: number,
  referencesAction: ResultSetReferencesAction | undefined,
  state: IDataViewerReferencesPresentationState | undefined,
): void {
  const dataViewerSettingsService = useService(DataViewerSettingsService);
  const connectionInfoResource = useService(ConnectionInfoResource);
  const session = useEffectSession();

  const executionContext = sourceModel.source.executionContext;
  const contextInfo = executionContext?.context;
  const connectionKey = state && contextInfo ? createConnectionParam(contextInfo.projectId, contextInfo.connectionId) : null;

  const { connection, ready } = useConnectionExactRead(connectionKey);
  const projectId = connectionKey?.projectId;
  const connectionId = connectionKey?.connectionId;
  const supportedFormats = connection?.supportedDataFormats;

  useEffect(() => {
    if (!state || !referencesAction) {
      return;
    }

    const { source } = sourceModel;
    const result = source.getResult(sourceResultIndex);

    if (result?.uniqueResultId !== referencesAction.result.uniqueResultId) {
      return;
    }

    const selection = source.getAction(result, ResultSetSelectAction);
    const data = source.getAction(result, ResultSetDataAction);
    const view = source.getAction(result, IDatabaseDataViewAction, GridViewAction);
    const model = state.model;

    if (connectionId !== undefined && (!session?.active || !ready || !supportedFormats)) {
      return;
    }

    const key = projectId !== undefined && connectionId !== undefined ? createConnectionParam(projectId, connectionId) : null;
    const fence = session && connectionInfoResource.captureReadContinuity(session);
    const readAdmitted = () =>
      !!key &&
      fence?.current() === true &&
      connectionInfoResource.isLoaded(key) &&
      !connectionInfoResource.getException(key) &&
      !connectionInfoResource.isOutdated(key);

    const readReference = () => {
      const result = source.getResult(sourceResultIndex);
      const executionContext = source.executionContext;
      const context = executionContext?.context;
      const activeRows = selection.getActiveRows().map(r => r.row);
      const fallback = view.rowKeys[0];
      const associations = referencesAction.associations;
      const association = associations.find(item => item.id === state.associationId) ?? associations[0];

      return {
        association: association && referencesAction.isAssociationCurrent(association) ? association : undefined,
        resultId:
          result &&
          context &&
          result.uniqueResultId === referencesAction.result.uniqueResultId &&
          result.contextId === context.id &&
          result.projectId === context.projectId &&
          result.connectionId === context.connectionId
            ? result.id
            : null,
        executionContext,
        context,
        activeRows: !activeRows.length && fallback ? [fallback] : activeRows,
      };
    };

    const equals = (a: ReturnType<typeof readReference>, b: ReturnType<typeof readReference>) =>
      a.association === b.association &&
      a.resultId === b.resultId &&
      a.executionContext === b.executionContext &&
      a.context?.id === b.context?.id &&
      a.context?.projectId === b.context?.projectId &&
      a.context?.connectionId === b.context?.connectionId &&
      isObjectsEqual(a.activeRows, b.activeRows);

    const sub = reaction(
      readReference,
      reference => {
        const { association, resultId, executionContext, context, activeRows } = reference;

        if (
          !association?.targetNodePath ||
          !resultId ||
          !executionContext ||
          !context ||
          !supportedFormats ||
          context.projectId !== projectId ||
          context.connectionId !== connectionId
        ) {
          model.source.clearReference();
          return;
        }

        const isCompositeKey = association.columnMapping.length > 1;
        const shouldUseDisjunctive = isCompositeKey && activeRows.length > 1;
        const constraints = shouldUseDisjunctive
          ? getDisjunctiveConstraints(association.columnMapping, activeRows, data)
          : getEqualityConstraints(association.columnMapping, activeRows, data);

        if (!constraints.length) {
          model.source.clearReference();
          return;
        }

        const options = {
          containerNodePath: association.targetNodePath,
          connectionKey: createConnectionParam(context.projectId, context.connectionId),
          constraints,
          whereFilter: '',
          anyConstraint: !isCompositeKey,
          shouldUseDisjunctive,
        };

        const wasCurrent = model.source.hasCurrentReference();

        if (!readAdmitted() || !model.source.admitReference(() => equals(reference, readReference()), readAdmitted)) {
          return;
        }

        model.source.setSupportedDataFormats(supportedFormats);
        model.setName(association.associationName);

        if (wasCurrent && model.source.executionContext === executionContext && isObjectsEqual(model.source.options, options)) {
          return;
        }

        model
          .setCountGain(dataViewerSettingsService.getDefaultRowsCount())
          .setSlice(0)
          .source.setOptions(options)
          .setExecutionContext(executionContext)
          .clearError();
      },
      { fireImmediately: true, equals, delay: 300 },
    );

    return sub;
  }, [
    connectionId,
    connectionInfoResource,
    dataViewerSettingsService,
    projectId,
    ready,
    referencesAction,
    session,
    sourceModel,
    sourceResultIndex,
    state,
    supportedFormats,
  ]);
}

function getEqualityConstraints(
  columnMapping: SqlReferenceColumnMapping[],
  rows: IGridRowKey[],
  data: ResultSetDataAction,
): SqlDataFilterConstraint[] {
  const constraints: SqlDataFilterConstraint[] = [];

  for (const mapping of columnMapping) {
    for (const row of rows) {
      const targetValue = data.getRowValue(row)?.[mapping.sourceColumnIndex];

      if (targetValue !== undefined) {
        constraints.push({
          attributeName: mapping.targetColumnName,
          attributePosition: mapping.targetColumnIndex,
          operator: 'EQUALS',
          value: targetValue,
        });
      }
    }
  }

  return constraints;
}

function getDisjunctiveConstraints(
  columnMapping: SqlReferenceColumnMapping[],
  rows: IGridRowKey[],
  data: ResultSetDataAction,
): SqlDataFilterConstraint[] {
  const keys: unknown[][] = [];

  for (const row of rows) {
    const rowValue = data.getRowValue(row);

    if (rowValue) {
      const values: unknown[] = [];

      for (const column of columnMapping) {
        const value = rowValue[column.sourceColumnIndex];

        if (isNotNullDefined(value)) {
          values.push(value);
        }
      }

      if (values.length === columnMapping.length) {
        keys.push(values);
      }
    }
  }

  if (!keys.length) {
    return [];
  }

  return columnMapping.map((column, index) => ({
    attributeName: column.targetColumnName,
    attributePosition: column.targetColumnIndex,
    operator: 'IN',
    value: keys.map(key => key[index]),
  }));
}
