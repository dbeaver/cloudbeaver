/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { type IDNDBoxSnapshot, useDNDBoxSnapshot } from '@cloudbeaver/core-ui';
import {
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY,
  GridViewAction,
  type IDatabaseDataModel,
  IDatabaseDataViewAction,
  type IGridColumnKey,
  isResultSetDataModel,
  ResultSetDataSource,
} from '@cloudbeaver/plugin-data-viewer';

import { ColumnDnDContext } from './ColumnDnDContext.js';

export function useDataEditorDnDBox(model: IDatabaseDataModel, resultIndex: number, columnKey: IGridColumnKey | null): IDNDBoxSnapshot<null> {
  const columnDnDContext = useContext(ColumnDnDContext);

  function getViewAction() {
    return isResultSetDataModel(model)
      ? (model.source as ResultSetDataSource).tryGetAction(resultIndex, IDatabaseDataViewAction, GridViewAction)
      : undefined;
  }

  function canDrop(context: IDataContextProvider): boolean {
    return (
      context.hasValue(DATA_CONTEXT_DV_DDM, model) &&
      context.hasValue(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex) &&
      !context.hasValue(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY, columnKey)
    );
  }

  return useDNDBoxSnapshot(
    {
      canDrop,
      onHover(context, _position, isOver) {
        if (columnKey && isOver) {
          const dndColumnKey = context.get(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY);
          const resultSetViewAction = getViewAction();
          let side: 'left' | 'right' = 'left';

          if (resultSetViewAction && dndColumnKey && resultSetViewAction.columnIndex(columnKey) > resultSetViewAction.columnIndex(dndColumnKey)) {
            side = 'right';
          }

          columnDnDContext?.setDropTarget(columnKey.index, side);
        }
      },
      onDrop(context) {
        columnDnDContext?.setDropTarget(null);

        if (!canDrop(context)) {
          return;
        }

        const dndColumnKey = context.get(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY);
        const resultSetViewAction = getViewAction();

        if (columnKey && dndColumnKey && resultSetViewAction) {
          resultSetViewAction.setColumnOrder(dndColumnKey, resultSetViewAction.columnIndex(columnKey));

          const isFromPinned = resultSetViewAction.isColumnPinned(dndColumnKey);
          const isToPinned = resultSetViewAction.isColumnPinned(columnKey);

          if (isFromPinned && !isToPinned) {
            resultSetViewAction.unpinColumns([dndColumnKey]);
          } else if (!isFromPinned && isToPinned) {
            resultSetViewAction.pinColumns([dndColumnKey]);
          }
        }
      },
    },
    () => null,
  );
}
