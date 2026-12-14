/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';
import { observable } from 'mobx';

import { GridDataKeysUtils, type GridSelectAction, type IGridColumnKey, type IGridDataKey, type IGridRowKey } from '@cloudbeaver/plugin-data-viewer';

import type { IColumnInfo, ITableData } from '../TableDataContext.js';
import { createGridSelectionContext } from './useGridSelectionContext.js';

function createHarness(rowCount = 5, colCount = 3) {
  let rows: IGridRowKey[] = Array.from({ length: rowCount }, (_, index) => ({ index, subIndex: 0 }));
  const columnKeys: IGridColumnKey[] = Array.from({ length: colCount }, (_, index) => ({ index }));
  const columns: IColumnInfo[] = [{ key: null }, ...columnKeys.map(key => ({ key }))];
  const selectedElements = observable.map<string, IGridDataKey[]>();
  let focusedElement: IGridDataKey | null = { row: rows[0]!, column: columnKeys[0]! };

  const tableData = {
    get rows() {
      return rows;
    },
    get columns() {
      return columns;
    },
    get columnKeys() {
      return columnKeys;
    },
    getRow(rowIndex: number) {
      return rows[rowIndex];
    },
    getColumn(columnIndex: number) {
      return columns[columnIndex];
    },
    getRowIndexFromKey(rowKey: IGridRowKey) {
      return rows.findIndex(row => GridDataKeysUtils.isEqual(rowKey, row));
    },
    getColumnIndexFromColumnKey(columnKey: IGridColumnKey) {
      return columns.findIndex(column => column.key !== null && GridDataKeysUtils.isEqual(column.key, columnKey));
    },
    inBounds(key: IGridDataKey) {
      return rows.some(row => GridDataKeysUtils.isEqual(row, key.row)) && columnKeys.some(column => GridDataKeysUtils.isEqual(column, key.column));
    },
    isIndexColumn(column: IColumnInfo) {
      return column.key === null;
    },
    isIndexColumnInRange(columnsRange: IColumnInfo[]) {
      return columnsRange.some(column => column.key === null);
    },
  } as unknown as ITableData;

  const selectionAction = {
    selectedElements,
    isSelected() {
      return selectedElements.size > 0;
    },
    getFocusedElement() {
      return focusedElement;
    },
    focus(key: IGridDataKey | null) {
      focusedElement = key;
    },
    getRowSelection(row: IGridRowKey) {
      return selectedElements.get(GridDataKeysUtils.serialize(row)) ?? [];
    },
    isElementSelected(key: Partial<IGridDataKey>): boolean {
      if (key.row === undefined) {
        return rows.every(row => selectionAction.isElementSelected({ row, column: key.column }));
      }

      const rowSelection = selectedElements.get(GridDataKeysUtils.serialize(key.row));

      if (!rowSelection) {
        return false;
      }

      if (key.column !== undefined) {
        return rowSelection.some(selected => GridDataKeysUtils.isEqual(selected.column, key.column!));
      }

      return rowSelection.length === columnKeys.length;
    },
    set(key: Partial<IGridDataKey>, selected: boolean) {
      if (key.row === undefined) {
        for (const row of rows) {
          selectionAction.set({ row, column: key.column }, selected);
        }

        return;
      }

      if (key.column === undefined) {
        for (const column of columnKeys) {
          selectionAction.set({ row: key.row, column }, selected);
        }

        return;
      }

      const serializedRow = GridDataKeysUtils.serialize(key.row);
      const existing = selectedElements.get(serializedRow) ?? [];

      if (selected) {
        if (!existing.some(item => GridDataKeysUtils.isEqual(item.column, key.column!))) {
          selectedElements.set(serializedRow, [...existing, { row: key.row, column: key.column }]);
        }
      } else {
        const next = existing.filter(item => !GridDataKeysUtils.isEqual(item.column, key.column!));

        if (next.length === 0) {
          selectedElements.delete(serializedRow);
        } else {
          selectedElements.set(serializedRow, next);
        }
      }
    },
    clear() {
      selectedElements.clear();
    },
  } as unknown as GridSelectAction;

  const context = createGridSelectionContext({
    tableData,
    selectionAction,
    getHeaderOrder: () => columnKeys.map(key => GridDataKeysUtils.serialize(key)),
  });

  function keyAt(rowIdx: number, colIdx: number): IGridDataKey {
    return { row: tableData.getRow(rowIdx)!, column: tableData.getColumn(colIdx)!.key! };
  }

  /** Simulates DataGridTable onMouseDownCapture -> react-data-grid focus move -> CellRenderer mouseUp */
  function clickCell(rowIdx: number, colIdx: number, options: { ctrl?: boolean; shift?: boolean } = {}) {
    const multiple = Boolean(options.ctrl);
    const range = Boolean(options.shift);

    if (multiple || range) {
      context.ensureSelectionAnchor();
    }

    const col = tableData.getColumn(colIdx);
    const row = tableData.getRow(rowIdx);
    selectionAction.focus(col?.key && row ? { row, column: col.key } : null);

    context.select({ rowIdx, colIdx }, multiple, range, false);
  }

  function getSelectedCoords(): Array<[number, number]> {
    const coords: Array<[number, number]> = [];

    for (const rowCells of selectedElements.values()) {
      for (const cell of rowCells) {
        coords.push([tableData.getRowIndexFromKey(cell.row), tableData.getColumnIndexFromColumnKey(cell.column)]);
      }
    }

    return coords.sort(([r1, c1], [r2, c2]) => r1 - r2 || c1 - c2);
  }

  function removeRow(rowIdx: number) {
    const removed = rows[rowIdx]!;
    rows = rows.filter((_, idx) => idx !== rowIdx);
    selectedElements.delete(GridDataKeysUtils.serialize(removed));

    if (focusedElement && GridDataKeysUtils.isEqual(focusedElement.row, removed)) {
      focusedElement = rows[0] ? { row: rows[0], column: focusedElement.column } : null;
    }
  }

  return { context, selectionAction, tableData, keyAt, clickCell, getSelectedCoords, removeRow };
}

describe('createGridSelectionContext', () => {
  test('Ctrl/Cmd-click includes the initially focused cell when starting multi-selection', () => {
    const { clickCell, getSelectedCoords } = createHarness();

    clickCell(1, 1);
    expect(getSelectedCoords()).toEqual([]);

    clickCell(3, 2, { ctrl: true });
    expect(getSelectedCoords()).toEqual([
      [1, 1],
      [3, 2],
    ]);
  });

  test('Ctrl/Cmd-click includes a cell focused via keyboard navigation', () => {
    const { selectionAction, keyAt, clickCell, getSelectedCoords } = createHarness();

    clickCell(0, 1);
    selectionAction.focus(keyAt(2, 1));

    clickCell(4, 1, { ctrl: true });
    expect(getSelectedCoords()).toEqual([
      [2, 1],
      [4, 1],
    ]);
  });

  test('Ctrl/Cmd-click on the already focused cell selects and then toggles it off', () => {
    const { clickCell, getSelectedCoords } = createHarness();

    clickCell(1, 1);
    clickCell(1, 1, { ctrl: true });
    expect(getSelectedCoords()).toEqual([[1, 1]]);

    clickCell(1, 1, { ctrl: true });
    expect(getSelectedCoords()).toEqual([]);
  });

  test('Ctrl-click advances the anchor for a subsequent Ctrl+Shift-click range', () => {
    const { clickCell, getSelectedCoords } = createHarness();

    clickCell(0, 1);
    clickCell(2, 1, { ctrl: true });
    clickCell(4, 1, { ctrl: true, shift: true });

    expect(getSelectedCoords()).toEqual([
      [0, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
  });

  test('Shift-click expands, contracts, and flips around the starting anchor', () => {
    const { clickCell, getSelectedCoords } = createHarness();

    clickCell(2, 1);

    clickCell(4, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [2, 1],
      [3, 1],
      [4, 1],
    ]);

    clickCell(3, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [2, 1],
      [3, 1],
    ]);

    clickCell(0, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
  });

  test('Shift-click starts from keyboard focus and works when no initial focus exists', () => {
    const { selectionAction, keyAt, clickCell, getSelectedCoords } = createHarness();

    selectionAction.focus(keyAt(1, 1));
    clickCell(3, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);

    const simple = createHarness();
    simple.selectionAction.focus(null);
    simple.clickCell(2, 1, { shift: true });
    expect(simple.getSelectedCoords()).toEqual([[2, 1]]);

    simple.clickCell(3, 1, { shift: true });
    expect(simple.getSelectedCoords()).toEqual([
      [2, 1],
      [3, 1],
    ]);
  });

  test('Shift-click recovers if the anchor row was removed while another cell stays selected', () => {
    const { clickCell, removeRow, getSelectedCoords } = createHarness();

    clickCell(0, 1);
    clickCell(2, 1, { ctrl: true });
    removeRow(2);

    // Focused cell moved to row 0 after row 2 was deleted; Shift-click should re-anchor instead of no-oping.
    clickCell(2, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
  });

  test('selectColumn resets the anchor so Shift-click does not jump to a previous cell', () => {
    const { context, selectionAction, keyAt, clickCell, getSelectedCoords } = createHarness(3, 3);

    clickCell(0, 1);
    context.selectColumn(2, false);
    selectionAction.focus(keyAt(1, 2));

    clickCell(2, 2, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  test('drag selection commits anchor to start cell and suppresses mouseUp select while dragging', () => {
    const { context, clickCell, getSelectedCoords } = createHarness();

    context.selectRange({ rowIdx: 1, colIdx: 1 }, { rowIdx: 2, colIdx: 1 }, false, true);
    // MouseUp during an active drag should not override the drag range.
    context.select({ rowIdx: 2, colIdx: 1 }, false, true, false);
    expect(context.isSelected(1, 1)).toBe(true);
    expect(context.isSelected(2, 1)).toBe(true);

    context.selectRange({ rowIdx: 1, colIdx: 1 }, { rowIdx: 2, colIdx: 1 }, false, false);
    expect(getSelectedCoords()).toEqual([
      [1, 1],
      [2, 1],
    ]);

    clickCell(3, 1, { shift: true });
    expect(getSelectedCoords()).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
  });
});
