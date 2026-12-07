/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IDNDBoxSnapshot, useDNDBoxSnapshot } from '@cloudbeaver/core-ui';
import {
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY,
  GridDataResultAction,
  type IDatabaseDataModel,
  IDatabaseDataResultAction,
  type IGridColumnKey,
  isResultSetDataSource,
  ResultSetDataSource,
} from '@cloudbeaver/plugin-data-viewer';

import type { IDVResultSetGroupingPresentationState } from './IDVResultSetGroupingPresentationState.js';
import type { IGroupingDataModel } from './useGroupingDataModel.js';
import type { SqlResultColumn } from '@cloudbeaver/core-sdk';

interface IGroupingQueryResult {
  dndBox: IDNDBoxSnapshot;
  dndThrowBox: IDNDBoxSnapshot;
}

export function useGroupingDnDColumns(
  state: IDVResultSetGroupingPresentationState,
  sourceModel: IDatabaseDataModel<any>,
  groupingModel: IGroupingDataModel,
): IGroupingQueryResult {
  function dropItem(source: ResultSetDataSource, resultIndex: number, columnKey: IGridColumnKey | null, outside: boolean) {
    if (!columnKey) {
      return;
    }

    const resultSetDataAction = source.getAction(resultIndex, IDatabaseDataResultAction, GridDataResultAction);
    //TODO: fix column abstraction
    const name = (resultSetDataAction.getColumn(columnKey) as SqlResultColumn | undefined)?.name;

    if (!name) {
      return;
    }

    try {
      let columnNames = [...new Set([...state.getQuerySnapshot().columns, name])];

      if (outside) {
        columnNames = columnNames.filter(n => n !== name);
      }

      state.updateQuery({ columns: columnNames });
    } catch (e) {}
  }

  const dndBox = useDNDBoxSnapshot({
    canDrop: context => {
      const model = context.get(DATA_CONTEXT_DV_DDM);

      return !!model && isResultSetDataSource(model.source) && context.has(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY) && model === sourceModel;
    },
    onDrop: context => {
      const model = context.get(DATA_CONTEXT_DV_DDM)!;
      const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
      const columnKey = context.get(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY)!;

      dropItem(model.source as unknown as ResultSetDataSource, resultIndex, columnKey, false);
    },
  });

  const dndThrowBox = useDNDBoxSnapshot({
    canDrop: context => {
      const model = context.get(DATA_CONTEXT_DV_DDM);

      return context.has(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY) && model?.id === groupingModel.model.id && isResultSetDataSource(model.source);
    },
    onDrop: context => {
      const model = context.get(DATA_CONTEXT_DV_DDM)!;
      const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
      const columnKey = context.get(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY)!;

      dropItem(model.source as unknown as ResultSetDataSource, resultIndex, columnKey, true);
    },
  });

  return {
    dndBox,
    dndThrowBox,
  };
}
