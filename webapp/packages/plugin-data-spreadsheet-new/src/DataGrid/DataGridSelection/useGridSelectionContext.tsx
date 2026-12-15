/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';
import { useRef } from 'react';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import { type IGridColumnKey, type IGridDataKey, type IGridRowKey, GridDataKeysUtils, GridSelectAction } from '@cloudbeaver/plugin-data-viewer';

import { isColumnInfo, type IColumnInfo, type ITableData } from '../TableDataContext.js';
import type { IDraggingPosition } from '../useGridDragging.js';
import type { IDataGridSelectionContext } from './DataGridSelectionContext.js';

interface IGridSelectionState {
  range: boolean;
  temporarySelection: Map<string, IGridDataKey[]>;
  rangeAnchor: IGridDataKey | null;
  setRange: (range: boolean) => void;
  setRangeAnchor: (cell: IGridDataKey | null) => void;
}

export function useGridSelectionContext(
  tableData: ITableData,
  selectionAction: GridSelectAction,
  getHeaderOrder: () => string[],
): IDataGridSelectionContext {
  const props = useObjectRef({ tableData, selectionAction, getHeaderOrder });
  const pendingClick = useRef<{ target: IGridDataKey; focus: IGridDataKey } | null>(null);

  const state = useObservableRef<IGridSelectionState>(
    () => ({
      range: false,
      temporarySelection: new Map<string, IGridDataKey[]>(),
      rangeAnchor: null,
      setRange(range) {
        this.range = range;
      },
      setRangeAnchor(cell) {
        this.rangeAnchor = cell;
      },
    }),
    { temporarySelection: observable },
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

    // Shift replaces the range even when all cells in the smaller range are already selected.
    let selected = multiple || columns.length === 0;
    const rowsSelection: IGridDataKey[][] = [];
    const columnsToSelect: Array<IGridColumnKey | undefined> = columns.length > 0 ? columns : [undefined];

    for (let rowIndex = firstRowIndex; rowIndex <= lastRowIndex; rowIndex++) {
      const row = props.tableData.getRow(rowIndex)!;

      selected &&= columnsToSelect.every(column => selectionAction.isElementSelected({ row, column }));

      if (temporary) {
        rowsSelection.push(selectionAction.getRowSelection(row));
      }
    }

    temporarySelection.clear();

    if (!multiple) {
      selectionAction.clear();
    }

    if (temporary) {
      const rowSelection = columns.length > 0 ? columns : props.tableData.columnKeys;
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

  function selectRange(startPosition: IDraggingPosition, lastPosition: IDraggingPosition, multiple: boolean, temporary = false) {
    state.setRange(temporary);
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
        state.setRangeAnchor({ row: startRow, column: startColumn.key });
      }

      selectRows(
        startRow,
        lastRow,
        isIndexColumnInRange ? undefined : columnsInRange.filter(column => column.key !== null).map(column => column.key!),
        multiple,
        temporary,
      );
    }
  }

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

    state.setRangeAnchor(null);
    state.temporarySelection.clear();

    const column = tableData.getColumn(colIdx)?.key ?? undefined;

    const selected = selectionAction.isElementSelected({ column });

    if (!multiple) {
      selectionAction.clear();
    }

    selectionAction.set({ column }, !selected);
  });

  function selectTable() {
    state.setRangeAnchor(null);
    state.temporarySelection.clear();
    props.selectionAction.set({}, true);
  }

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

  function handleCellMouseDown(cell: IDraggingPosition, event: React.MouseEvent) {
    pendingClick.current = null;
    const modified = event.ctrlKey || event.metaKey || event.shiftKey;

    if (event.button !== 0 || !modified) {
      return;
    }

    const row = props.tableData.getRow(cell.rowIdx);
    const column = props.tableData.getColumn(cell.colIdx)?.key;

    if (!row || !column) {
      return;
    }

    // DataGrid calls onCellMouseDown before moving focus. Selection is applied on mouseup.
    const target = { row, column };
    const focus = props.selectionAction.getFocusedElement();

    if (focus && !GridDataKeysUtils.isElementsKeyEqual(focus, target)) {
      pendingClick.current = { target, focus };
    }
  }

  function selectCell(key: IGridDataKey, multiple: boolean, previousFocus: IGridDataKey | null) {
    const { temporarySelection } = state;
    const { selectionAction } = props;
    temporarySelection.clear();

    const selected = selectionAction.isElementSelected(key);

    if (!multiple) {
      selectionAction.clear();
      return;
    }

    if (previousFocus && !selectionAction.isSelected() && props.tableData.inBounds(previousFocus)) {
      selectionAction.set(previousFocus, true);
    }

    selectionAction.set(key, !selected);
  }

  function select(cell: IDraggingPosition, multiple: boolean, range: boolean, temporary: boolean) {
    const click = pendingClick.current;
    pendingClick.current = null;

    if (state.range) {
      return;
    }

    const { tableData, selectionAction } = props;
    const column = tableData.getColumn(cell.colIdx);
    const row = tableData.getRow(cell.rowIdx);

    if (!row || !column) {
      return;
    }

    if (column.key === null) {
      state.setRangeAnchor(null);
      selectRows(row, row, undefined, multiple, temporary);

      return;
    }

    const key = { row, column: column.key };
    const previousFocus = click && GridDataKeysUtils.isElementsKeyEqual(click.target, key) ? click.focus : null;

    if (range) {
      const anchor = selectionAction.isSelected() && state.rangeAnchor ? state.rangeAnchor : previousFocus;
      const start = anchor && tableData.inBounds(anchor) ? getPosition(anchor) : cell;

      selectRange(start, cell, multiple, temporary);

      return;
    }

    state.setRangeAnchor(key);
    selectCell(key, multiple, previousFocus);
  }

  function getPosition(key: IGridDataKey): IDraggingPosition {
    return {
      rowIdx: props.tableData.getRowIndexFromKey(key.row),
      colIdx: props.tableData.getColumnIndexFromColumnKey(key.column),
    };
  }

  function getFocusedElementPosition() {
    const element = props.selectionAction.getFocusedElement();

    if (!element) {
      return null;
    }

    const { rowIdx, colIdx } = getPosition(element);

    return { rowIdx, columnIdx: colIdx };
  }

  function clearSelection() {
    state.setRangeAnchor(null);
    state.temporarySelection.clear();
    props.selectionAction.clear();
  }

  return useObjectRef<IDataGridSelectionContext>(
    () => ({
      get selectedCells() {
        return props.selectionAction.selectedElements;
      },
      handleCellMouseDown,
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
