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
import { type GridSelectAction, type IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

import type { ITableData } from '../TableDataContext.js';
import { useGridDragging } from '../useGridDragging.js';
import { useGridSelectionContext } from './useGridSelectionContext.js';

async function renderGrid() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

  const row = { index: 0, subIndex: 0 };
  const columns = [{ key: { index: 0 } }, { key: { index: 1 } }, { key: { index: 2 } }];
  const tableData: Partial<ITableData> = {
    getRow: () => row,
    getColumn: (index: number) => columns[index],
    isIndexColumn: () => false,
    isIndexColumnInRange: () => false,
    getRowIndexFromKey: key => key.index,
    getColumnIndexFromColumnKey: key => key.index,
  };

  let focusedCell: IGridDataKey | null = null;
  const selectedCells = new Map<string, IGridDataKey[]>();
  const selectionAction: Partial<GridSelectAction> = {
    getFocusedElement: () => focusedCell,
    getRowSelection: () => [...selectedCells.values()].flat(),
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
  };

  function TestGrid() {
    const selection = useGridSelectionContext(tableData as ITableData, selectionAction as GridSelectAction, () =>
      columns.map(({ key }) => String(key.index)),
    );

    const handlers = useGridDragging(selection, () => {});

    return (
      <div {...handlers}>
        <DataGrid
          rowCount={{ get: () => 1, subscribe: () => () => {} }}
          columnCount={{ get: () => columns.length, subscribe: () => () => {} }}
          getHeaderPinned={() => true}
          getHeaderWidth={() => 80}
          cellElement={{
            get: (rowIdx, colIdx, _, renderDefaultCell) =>
              renderDefaultCell({
                'data-row-index': rowIdx,
                'data-column-index': colIdx,
              }),
            subscribe: () => () => {},
          }}
          onFocus={({ colIdx }) => {
            focusedCell = { row, column: columns[colIdx]!.key };
          }}
        />
      </div>
    );
  }

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  function mouse(cell: Element, type: string, modifiers?: MouseEventInit) {
    act(() => {
      cell.dispatchEvent(new MouseEvent(type, { bubbles: true, ...modifiers }));
    });
  }

  function click(cell: Element, modifiers?: MouseEventInit) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      mouse(cell, type, modifiers);
    }
  }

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

  const cells = container.querySelectorAll('[role="gridcell"]');

  expect(cells).toHaveLength(3);

  return {
    first: cells[0]!,
    second: cells[1]!,
    third: cells[2]!,
    click,
    mouse,
    selected: () => [...selectedCells.values()].flat().map(cell => cell.column.index),
    focused: () => focusedCell?.column.index,
  };
}

test.each(['ctrlKey', 'metaKey'] as const)('starts a multi-selection from the previously focused cell with %s', async modifier => {
  const { first, second, third, click, focused, selected } = await renderGrid();

  click(first);
  expect(selected()).toEqual([]);
  click(second, { [modifier]: true });
  expect(selected()).toEqual([0, 1]);
  expect(focused()).toBe(1);

  click(third, { [modifier]: true });
  click(first, { [modifier]: true });
  expect(selected()).toEqual([1, 2]);
  click(second);
  expect(selected()).toEqual([]);
});

test('starts from keyboard focus rather than the last clicked cell', async () => {
  const { first, third, click, focused, selected } = await renderGrid();
  click(first);

  act(() => {
    first.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight', code: 'ArrowRight' }));
  });

  expect(focused()).toBe(1);
  click(third, { ctrlKey: true });
  expect(selected()).toEqual([1, 2]);
});

test('cancels a press released outside the grid and uses the next gesture’s focus', async () => {
  const { first, second, third, mouse, click, selected } = await renderGrid();

  click(first);
  mouse(second, 'mousedown', { ctrlKey: true });
  mouse(document.body, 'mouseup', { ctrlKey: true });
  mouse(second, 'mouseup', { ctrlKey: true });
  expect(selected()).toEqual([]);
  click(third, { ctrlKey: true });
  expect(selected()).toEqual([1, 2]);
});

test('commits Shift and drag ranges without toggling the last cell', async () => {
  const { first, second, third, click, mouse, selected } = await renderGrid();

  click(first);
  click(third, { shiftKey: true });
  expect(selected()).toEqual([0, 1, 2]);
  click(first);
  mouse(second, 'mousedown');
  mouse(third, 'mousemove', { clientX: 50 });
  mouse(third, 'mouseup');
  expect(selected()).toEqual([1, 2]);
});
