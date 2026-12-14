/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { type IGridColumnKey, type IGridDataKey, type IGridRowKey, GridDataKeysUtils, GridSelectAction } from '@cloudbeaver/plugin-data-viewer';

import { isColumnInfo, type IColumnInfo, type ITableData } from '../TableDataContext.js';
import type { IDataGridSelectionContext } from './DataGridSelectionContext.js';

interface IDataGridSelectionContextPrivate extends IDataGridSelectionContext {
  tableData: ITableData;
  selectionAction: GridSelectAction;
  getHeaderOrder: () => string[];
  range: boolean;
  temporarySelection: Map<string, IGridDataKey[]>;
  selectionAnchor: IGridDataKey | null;
  selectRows: (startRow: IGridRowKey, lastRow: IGridRowKey, columns?: IGridColumnKey[], multiple?: boolean, temporary?: boolean) => void;
  getColumnsInSelectionRange: (startColIdx: string, endColIdx: string) => IColumnInfo[];
  selectCell: (key: IGridDataKey, multiple: boolean) => void;
}

export function useGridSelectionContext(
  tableData: ITableData,
  selectionAction: GridSelectAction,
  getHeaderOrder: () => string[],
): IDataGridSelectionContext {
  return useObservableRef<IDataGridSelectionContextPrivate>(
    () => ({
      range: false,
      temporarySelection: new Map<string, IGridDataKey[]>(),
      selectionAnchor: null,
      get selectedCells(): Map<string, IGridDataKey[]> {
        return this.selectionAction.selectedElements;
      },
      selectRows(startRow, lastRow, columns = [], multiple = false, temporary = false) {
        const startPosition = this.tableData.getRowIndexFromKey(startRow);
        const lastPosition = this.tableData.getRowIndexFromKey(lastRow);

        const firstRowIndex = Math.min(startPosition, lastPosition);
        const lastRowIndex = Math.max(startPosition, lastPosition);

        let selected = multiple || columns.length === 0;
        const rowsSelection: IGridDataKey[][] = [];
        const columnsToSelect: Array<IGridColumnKey | undefined> = columns.length > 0 ? columns : [undefined];

        for (let rowIndex = firstRowIndex; rowIndex <= lastRowIndex; rowIndex++) {
          const row = this.tableData.getRow(rowIndex)!;

          if (selected) {
            for (const column of columnsToSelect) {
              if (!this.selectionAction.isElementSelected({ row, column })) {
                selected = false;
                break;
              }
            }
          }

          if (temporary) {
            rowsSelection.push(this.selectionAction.getRowSelection(row));
          }
        }

        this.temporarySelection.clear();

        if (!multiple) {
          this.selectionAction.clear();
        }

        if (temporary) {
          const rowSelection = columns;

          if (columns.length === 0) {
            for (const column of this.tableData.columns) {
              if (column.key !== null) {
                rowSelection.push(column.key);
              }
            }
          }

          let i = 0;

          for (let rowIdx = firstRowIndex; rowIdx <= lastRowIndex; rowIdx++) {
            const row = this.tableData.getRow(rowIdx)!;
            const newElements = rowSelection
              .filter(element => !rowsSelection[i]!.some(column => GridDataKeysUtils.isEqual(column.column, element)))
              .map<IGridDataKey>(column => ({ row, column }));

            this.temporarySelection.set(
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
          const row = this.tableData.getRow(rowIndex);

          for (const column of columnsToSelect) {
            this.selectionAction.set({ row, column }, !selected);
          }
        }
      },
      selectRange(startPosition, lastPosition, multiple, temporary = false) {
        this.range = temporary;
        this.temporarySelection.clear();
        const startColumn = this.tableData.getColumn(startPosition.colIdx);
        const lastColumn = this.tableData.getColumn(lastPosition.colIdx);

        if (!startColumn?.key || !lastColumn?.key) {
          return;
        }

        const columnsInRange = this.getColumnsInSelectionRange(
          GridDataKeysUtils.serialize(startColumn.key),
          GridDataKeysUtils.serialize(lastColumn.key),
        );

        const isIndexColumnInRange = this.tableData.isIndexColumnInRange(columnsInRange);
        const startRow = this.tableData.getRow(startPosition.rowIdx);
        const lastRow = this.tableData.getRow(lastPosition.rowIdx);

        if (startRow && lastRow) {
          if (!temporary) {
            this.selectionAnchor = { row: startRow, column: startColumn.key };
          }

          this.selectRows(
            startRow,
            lastRow,
            isIndexColumnInRange ? undefined : columnsInRange.filter(column => column.key !== null).map(column => column.key!),
            multiple,
            temporary,
          );
        }
      },
      getColumnsInSelectionRange(startColIdx, endColIdx) {
        const visualOrder = this.getHeaderOrder();

        const startVisualPos = visualOrder.indexOf(startColIdx);
        const endVisualPos = visualOrder.indexOf(endColIdx);

        if (startVisualPos === -1 || endVisualPos === -1) {
          return [];
        }

        const minVisualPos = Math.min(startVisualPos, endVisualPos);
        const maxVisualPos = Math.max(startVisualPos, endVisualPos);
        const dataIndicesInRange = visualOrder.slice(minVisualPos, maxVisualPos + 1);

        return dataIndicesInRange
          .map(key => this.tableData.getColumn(this.tableData.getColumnIndexFromColumnKey({ index: Number(key) })))
          .filter(isColumnInfo);
      },
      selectColumn(colIdx, multiple) {
        this.selectionAnchor = null;
        this.temporarySelection.clear();

        const column = this.tableData.getColumn(colIdx)?.key ?? undefined;

        const selected = this.selectionAction.isElementSelected({ column });

        if (!multiple) {
          this.selectionAction.clear();
        }

        this.selectionAction.set({ column }, !selected);
      },
      selectTable() {
        this.selectionAnchor = null;
        this.temporarySelection.clear();
        this.selectionAction.set({}, true);
      },
      isSelected(rowIdx, colIdx) {
        const column = this.tableData.getColumn(colIdx)?.key ?? undefined;

        const row = this.tableData.getRow(rowIdx);

        if (!row) {
          return false;
        }

        const temporaryRowSelection = this.temporarySelection.get(GridDataKeysUtils.serialize(row));

        if (temporaryRowSelection) {
          if (column === undefined) {
            return (temporaryRowSelection || []).length === this.tableData.columnKeys.length;
          }

          return temporaryRowSelection.some(key => GridDataKeysUtils.isEqual(key.column, column));
        }

        return this.selectionAction.isElementSelected({ row, column });
      },
      ensureSelectionAnchor() {
        if (!this.selectionAction.isSelected() || !this.selectionAnchor || !this.tableData.inBounds(this.selectionAnchor)) {
          this.selectionAnchor = this.selectionAction.getFocusedElement();
        }
      },
      selectCell(key, multiple) {
        this.temporarySelection.clear();

        const selected = this.selectionAction.isElementSelected(key);

        if (!multiple) {
          this.selectionAction.clear();
          this.selectionAnchor = key;

          return;
        }

        if (
          this.selectionAnchor &&
          !this.selectionAction.isSelected() &&
          this.tableData.inBounds(this.selectionAnchor) &&
          !GridDataKeysUtils.isElementsKeyEqual(this.selectionAnchor, key)
        ) {
          this.selectionAction.set(this.selectionAnchor, true);
        }

        this.selectionAction.set(key, !selected);
        this.selectionAnchor = key;
      },
      select(cell, multiple, range, temporary) {
        if (this.range) {
          return;
        }

        const column = this.tableData.getColumn(cell.colIdx);

        if (!column) {
          return;
        }

        const isIndexColumn = this.tableData.isIndexColumn(column);
        const row = this.tableData.getRow(cell.rowIdx);

        if (!row) {
          return;
        }

        if (range && !isIndexColumn && column.key !== null) {
          const anchor = this.selectionAnchor && this.tableData.inBounds(this.selectionAnchor) ? this.selectionAnchor : { row, column: column.key };

          const rowIdx = this.tableData.getRowIndexFromKey(anchor.row);
          const colIdx = this.tableData.getColumnIndexFromColumnKey(anchor.column);

          this.selectRange({ rowIdx, colIdx }, cell, multiple, temporary);

          return;
        }

        if (isIndexColumn) {
          this.selectionAnchor = null;
          this.selectRows(row, row, undefined, multiple, temporary);

          return;
        }

        if (column.key !== null) {
          this.selectCell({ row, column: column.key }, multiple);
        }
      },
      getFocusedElementPosition() {
        const element = this.selectionAction.getFocusedElement();

        if (!element) {
          return null;
        }

        const column = this.tableData.getColumnIndexFromColumnKey(element.column);
        const row = this.tableData.getRowIndexFromKey(element.row);

        return { rowIdx: row, columnIdx: column };
      },
      clearSelection() {
        this.selectionAnchor = null;
        this.temporarySelection.clear();
        this.selectionAction.clear();
      },
    }),
    {
      tableData: observable.ref,
      selectionAction: observable.ref,
      temporarySelection: observable,
      selectRows: action,
      selectRange: action.bound,
      selectColumn: action.bound,
      selectTable: action.bound,
      ensureSelectionAnchor: action.bound,
      selectCell: action,
      clearSelection: action.bound,
    },
    { tableData, selectionAction, getHeaderOrder },
    ['select', 'isSelected', 'getFocusedElementPosition'],
  );
}
