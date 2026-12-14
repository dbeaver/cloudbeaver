/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { act, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';

import { DataGrid } from '@cloudbeaver/plugin-data-grid';
import type { GridSelectAction, IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

import type { ITableData } from '../TableDataContext.js';
import { useGridSelectionContext } from './useGridSelectionContext.js';

test.each(['ctrlKey', 'metaKey'] as const)('starts a multi-selection from the previously focused cell with %s', async modifier => {
  const row = { index: 0, subIndex: 0 };
  const tableData: Partial<ITableData> = {
    getRow: () => row,
    getColumn: index => ({ key: { index } }),
    isIndexColumn: () => false,
  };

  let focus: IGridDataKey | null = null;
  const selected = new Set<number>();
  const action: Partial<GridSelectAction> = {
    getFocusedElement: () => focus,
    isSelected: () => selected.size > 0,
    isElementSelected: (key: IGridDataKey) => selected.has(key.column.index),
    set({ column }: IGridDataKey, value: boolean) {
      if (value) {
        selected.add(column.index);
      } else {
        selected.delete(column.index);
      }
    },
    clear: () => selected.clear(),
  };

  function TestGrid() {
    const selection = useGridSelectionContext(tableData as ITableData, action as GridSelectAction, () => []);

    return (
      <DataGrid
        rowCount={{ get: () => 1, subscribe: () => () => {} }}
        columnCount={{ get: () => 2, subscribe: () => () => {} }}
        getHeaderPinned={() => true}
        getHeaderWidth={() => 80}
        cellElement={{
          get: (rowIdx, colIdx, _, renderCell) =>
            renderCell({
              onMouseDownCapture: () => selection.beginSelection({ rowIdx, colIdx }),
              onMouseUp: event => selection.select({ rowIdx, colIdx }, event.ctrlKey || event.metaKey, event.shiftKey, false),
            }),
          subscribe: () => () => {},
        }}
        onFocus={({ colIdx }) => {
          focus = { row, column: { index: colIdx } };
        }}
      />
    );
  }

  function click(cell: Element, modifiers?: MouseEventInit) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      act(() => {
        cell.dispatchEvent(new MouseEvent(type, { bubbles: true, ...modifiers }));
      });
    }
  }

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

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

  const [first, second] = container.querySelectorAll('[role="gridcell"]');
  click(first!);
  expect(selected.size).toBe(0);
  click(second!, { [modifier]: true });
  expect([...selected]).toEqual([0, 1]);
  expect(action.getFocusedElement!()?.column.index).toBe(1);
  click(first!, { [modifier]: true });
  expect([...selected]).toEqual([1]);
});
