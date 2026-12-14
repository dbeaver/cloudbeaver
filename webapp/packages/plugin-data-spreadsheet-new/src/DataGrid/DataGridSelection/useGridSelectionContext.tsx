/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import { type IGridColumnKey, type IGridDataKey, type IGridRowKey, GridDataKeysUtils, GridSelectAction } from '@cloudbeaver/plugin-data-viewer';

import { isColumnInfo, type IColumnInfo, type ITableData } from '../TableDataContext.js';
import type { IDraggingPosition } from '../useGridDragging.js';
import type { IDataGridSelectionContext } from './DataGridSelectionContext.js';

interface IGridSelectionState {
  range: boolean;
  temporarySelection: Map<string, IGridDataKey[]>;
  selectionAnchor: IGridDataKey | null;
  setRange: (range: boolean) => void;
  setSelectionAnchor: (anchor: IGridDataKey | null) => void;
  ensureSelectionAnchor: IDataGridSelectionContext['ensureSelectionAnchor'];
}

export function useGridSelectionContext(
  tableData: ITableData,
  selectionAction: GridSelectAction,
  getHeaderOrder: () => string[],
): IDataGridSelectionContext {
  const props = useObjectRef({ tableData, selectionAction, getHeaderOrder });

  const state = useObservableRef<IGridSelectionState>(
    () => ({
      range: false,
      temporarySelection: new Map<string, IGridDataKey[]>(),
      selectionAnchor: null,
      setRange(range) {
        this.range = range;
      },
      setSelectionAnchor(anchor) {
        this.selectionAnchor = anchor;
      },
      ensureSelectionAnchor() {
        if (!props.selectionAction.isSelected() || !this.selectionAnchor || !props.tableData.inBounds(this.selectionAnchor)) {
          this.selectionAnchor = props.selectionAction.getFocusedElement();
        }
      },
    }),
    {
      temporarySelection: observable,
      setRange: action.bound,
      setSelectionAnchor: action.bound,
      ensureSelectionAnchor: action.bound,
    },
    false,
  );

  const selectRows = action(function selectRows(
    startRow: IGridRowKey,
    lastRow: IGridRowKey,
    columns: IGridColumnKey[] = [],
    multiple = false,
    temporary = false,
  ) {
    const { selectionAction } = props;
    const { temporarySelection } = state;

    const startPosition = props.tableData.getRowIndexFromKey(startRow);
    const lastPosition = props.tableData.getRowIndexFromKey(lastRow);

    const firstRowIndex = Math.min(startPosition, lastPosition);
    const lastRowIndex = Math.max(startPosition, lastPosition);

    let selected = multiple || columns.length === 0;
    const rowsSelection: IGridDataKey[][] = [];
    const columnsToSelect: Array<IGridColumnKey | undefined> = columns.length > 0 ? columns : [undefined];

    for (let rowIndex = firstRowIndex; rowIndex <= lastRowIndex; rowIndex++) {
      const row = props.tableData.getRow(rowIndex)!;

      if (selected) {
        for (const column of columnsToSelect) {
          if (!selectionAction.isElementSelected({ row, column })) {
            selected = false;
            break;
          }
        }
      }

      if (temporary) {
        rowsSelection.push(selectionAction.getRowSelection(row));
      }
    }

    temporarySelection.clear();

    if (!multiple) {
      selectionAction.clear();
    }

    if (temporary) {
      const rowSelection = columns;

      if (columns.length === 0) {
        for (const column of props.tableData.columns) {
          if (column.key !== null) {
            rowSelection.push(column.key);
          }
        }
      }

      let i = 0;

      for (let rowIdx = firstRowIndex; rowIdx <= lastRowIndex; rowIdx++) {
        const row = props.tableData.getRow(rowIdx)!;
        const newElements = rowSelection
          .filter(element => !rowsSelection[i]!.some(column => GridDataKeysUtils.isEqual(column.column, element)))
          .map<IGridDataKey>(column => ({ row, column }));

        temporarySelection.set(
          GridDataKeysUtils.serialize(row),
          [...rowsSelection[i]!, ...newElements].filter(column => {
            if (selected) {
              return !rowSelection.some(key => GridDataKeysUtils.isEqual(key, column.column));
            }

            return true;
          }),
        );

        i++;
      }

      return;
    }

    for (let rowIndex = firstRowIndex; rowIndex <= lastRowIndex; rowIndex++) {
      const row = props.tableData.getRow(rowIndex);

      for (const column of columnsToSelect) {
        selectionAction.set({ row, column }, !selected);
      }
    }
  });

  const selectRange = action(function selectRange(
    startPosition: IDraggingPosition,
    lastPosition: IDraggingPosition,
    multiple: boolean,
    temporary = false,
  ) {
    state.setRange(temporary);
    state.temporarySelection.clear();
    const startColumn = props.tableData.getColumn(startPosition.colIdx);
    const lastColumn = props.tableData.getColumn(lastPosition.colIdx);

    if (!startColumn?.key || !lastColumn?.key) {
      return;
    }

    const columnsInRange = getColumnsInSelectionRange(GridDataKeysUtils.serialize(startColumn.key), GridDataKeysUtils.serialize(lastColumn.key));
    const isIndexColumnInRange = props.tableData.isIndexColumnInRange(columnsInRange);
    const startRow = props.tableData.getRow(startPosition.rowIdx);
    const lastRow = props.tableData.getRow(lastPosition.rowIdx);

    if (startRow && lastRow) {
      if (!temporary) {
        state.setSelectionAnchor({ row: startRow, column: startColumn.key });
      }

      selectRows(
        startRow,
        lastRow,
        isIndexColumnInRange ? undefined : columnsInRange.filter(column => column.key !== null).map(column => column.key!),
        multiple,
        temporary,
      );
    }
  });

  function getColumnsInSelectionRange(startColIdx: string, endColIdx: string): IColumnInfo[] {
    const { getHeaderOrder, tableData } = props;

    const visualOrder = getHeaderOrder();

    const startVisualPos = visualOrder.indexOf(startColIdx);
    const endVisualPos = visualOrder.indexOf(endColIdx);

    if (startVisualPos === -1 || endVisualPos === -1) {
      return [];
    }

    const minVisualPos = Math.min(startVisualPos, endVisualPos);
    const maxVisualPos = Math.max(startVisualPos, endVisualPos);
    const dataIndicesInRange = visualOrder.slice(minVisualPos, maxVisualPos + 1);

    return dataIndicesInRange.map(key => tableData.getColumn(tableData.getColumnIndexFromColumnKey({ index: Number(key) }))).filter(isColumnInfo);
  }

  const selectColumn = action(function selectColumn(colIdx: number, multiple: boolean) {
    const { selectionAction, tableData } = props;

    state.setSelectionAnchor(null);
    state.temporarySelection.clear();

    const column = tableData.getColumn(colIdx)?.key ?? undefined;

    const selected = selectionAction.isElementSelected({ column });

    if (!multiple) {
      selectionAction.clear();
    }

    selectionAction.set({ column }, !selected);
  });

  const selectTable = action(function selectTable() {
    state.setSelectionAnchor(null);
    state.temporarySelection.clear();
    props.selectionAction.set({}, true);
  });

  function isSelected(rowIdx: number, colIdx: number) {
    const column = props.tableData.getColumn(colIdx)?.key ?? undefined;

    const row = props.tableData.getRow(rowIdx);

    if (!row) {
      return false;
    }

    const temporaryRowSelection = state.temporarySelection.get(GridDataKeysUtils.serialize(row));

    if (temporaryRowSelection) {
      if (column === undefined) {
        return (temporaryRowSelection || []).length === props.tableData.columnKeys.length;
      }

      return temporaryRowSelection.some(key => GridDataKeysUtils.isEqual(key.column, column));
    }

    return props.selectionAction.isElementSelected({ row, column });
  }

  const selectCell = action(function selectCell(key: IGridDataKey, multiple: boolean) {
    const { temporarySelection, selectionAnchor } = state;
    const { selectionAction } = props;
    temporarySelection.clear();

    const selected = selectionAction.isElementSelected(key);

    if (!multiple) {
      selectionAction.clear();
      state.setSelectionAnchor(key);

      return;
    }

    if (
      selectionAnchor &&
      !selectionAction.isSelected() &&
      props.tableData.inBounds(selectionAnchor) &&
      !GridDataKeysUtils.isElementsKeyEqual(selectionAnchor, key)
    ) {
      selectionAction.set(selectionAnchor, true);
    }

    selectionAction.set(key, !selected);
    state.setSelectionAnchor(key);
  });

  function select(cell: IDraggingPosition, multiple: boolean, range: boolean, temporary: boolean) {
    if (state.range) {
      return;
    }

    const column = props.tableData.getColumn(cell.colIdx);

    if (!column) {
      return;
    }

    const isIndexColumn = props.tableData.isIndexColumn(column);
    const row = props.tableData.getRow(cell.rowIdx);

    if (!row) {
      return;
    }

    if (range && !isIndexColumn && column.key !== null) {
      const anchor = state.selectionAnchor && props.tableData.inBounds(state.selectionAnchor) ? state.selectionAnchor : { row, column: column.key };

      const rowIdx = props.tableData.getRowIndexFromKey(anchor.row);
      const colIdx = props.tableData.getColumnIndexFromColumnKey(anchor.column);

      selectRange({ rowIdx, colIdx }, cell, multiple, temporary);

      return;
    }

    if (isIndexColumn) {
      state.setSelectionAnchor(null);
      selectRows(row, row, undefined, multiple, temporary);

      return;
    }

    if (column.key !== null) {
      selectCell({ row, column: column.key }, multiple);
    }
  }

  function getFocusedElementPosition() {
    const element = props.selectionAction.getFocusedElement();

    if (!element) {
      return null;
    }

    const column = props.tableData.getColumnIndexFromColumnKey(element.column);
    const row = props.tableData.getRowIndexFromKey(element.row);

    return { rowIdx: row, columnIdx: column };
  }

  const clearSelection = action(function clearSelection() {
    state.setSelectionAnchor(null);
    state.temporarySelection.clear();
    props.selectionAction.clear();
  });

  return useObjectRef<IDataGridSelectionContext>(
    () => ({
      get selectedCells() {
        return props.selectionAction.selectedElements;
      },
      ensureSelectionAnchor: state.ensureSelectionAnchor,
      select,
      selectColumn,
      selectTable,
      getFocusedElementPosition,
      isSelected,
      selectRange,
      clearSelection,
    }),
    false,
  );
}
