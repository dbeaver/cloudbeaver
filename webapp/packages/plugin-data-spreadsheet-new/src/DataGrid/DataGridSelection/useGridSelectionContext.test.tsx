/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { act, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { DataGrid } from '@cloudbeaver/plugin-data-grid';
import { type GridSelectAction, type IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

import type { ITableData } from '../TableDataContext.js';
import { useGridSelectionContext } from './useGridSelectionContext.js';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each(['ctrlKey', 'metaKey'] as const)('starts a multi-selection from the previously focused cell with %s', async modifier => {
  const row = { index: 0, subIndex: 0 };
  const columns = [{ key: { index: 0 } }, { key: { index: 1 } }, { key: { index: 2 } }];
  const tableData: Pick<ITableData, 'getRow' | 'getColumn' | 'isIndexColumn'> = {
    getRow: () => row,
    getColumn: (index: number) => columns[index],
    isIndexColumn: () => false,
  };

  let focusedCell: IGridDataKey | null = null;
  const selectedCells = new Map<string, IGridDataKey[]>();
  const selectionAction = {
    get elements() {
      return [...selectedCells.values()].flat();
    },
    getFocusedElement: () => focusedCell,
    selectedElements: selectedCells,
    isSelected: () => selectedCells.size > 0,
    isElementSelected: (key: IGridDataKey) => selectedCells.has(String(key.column.index)),
    set(key: IGridDataKey, selected: boolean) {
      if (selected) {
        selectedCells.set(String(key.column.index), [key]);
      } else {
        selectedCells.delete(String(key.column.index));
      }
    },
    clear: () => selectedCells.clear(),
  } as GridSelectAction;

  function TestGrid() {
    const selection = useGridSelectionContext(tableData as ITableData, selectionAction, () => columns.map(({ key }) => String(key.index)));

    return (
      <DataGrid
        rowCount={{ get: () => 1, subscribe: () => () => {} }}
        columnCount={{ get: () => columns.length, subscribe: () => () => {} }}
        getHeaderPinned={() => true}
        getHeaderWidth={() => 80}
        cellElement={{
          get: (rowIdx, colIdx, _, renderDefaultCell) =>
            renderDefaultCell({
              onMouseDownCapture: event => selection.handleCellMouseDown({ rowIdx, colIdx }, event),
              onMouseUp: event => selection.handleCellMouseUp({ rowIdx, colIdx }, event),
            }),
          subscribe: () => () => {},
        }}
        onFocus={({ colIdx }) => {
          focusedCell = { row, column: columns[colIdx]!.key };
        }}
      />
    );
  }

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  function click(cell: Element, modifiers?: MouseEventInit) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      act(() => {
        cell.dispatchEvent(new MouseEvent(type, { bubbles: true, ...modifiers }));
      });
    }
  }

  try {
    act(() => {
      root.render(
        <Suspense fallback={null}>
          <TestGrid />
        </Suspense>,
      );
    });

    await act(async () => {
      await vi.dynamicImportSettled();
    });

    const cells = container.querySelectorAll('[role="gridcell"]');

    expect(cells).toHaveLength(3);

    const [first, second, third] = cells;

    click(first!);
    expect(selectionAction.elements).toHaveLength(0);

    click(second!, { [modifier]: true });
    expect(selectionAction.elements.map(cell => cell.column.index)).toEqual([0, 1]);
    expect(focusedCell).toEqual({ row, column: columns[1]!.key });

    click(third!, { [modifier]: true });
    click(first!, { [modifier]: true });
    expect(selectionAction.elements.map(cell => cell.column.index)).toEqual([1, 2]);

    click(second!);
    expect(selectionAction.elements).toHaveLength(0);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
