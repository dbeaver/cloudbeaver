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
import { GridSelectAction, type GridViewAction, type IDatabaseDataResult, type IDatabaseDataSource } from '@cloudbeaver/plugin-data-viewer';

import type { ITableData } from '../TableDataContext.js';
import { useGridSelectionContext } from './useGridSelectionContext.js';

async function renderGrid(order = [0, 1, 2]) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

  const rows = Array.from({ length: 5 }, (_, index) => ({ index, subIndex: 0 }));
  const columns = ['A', 'B', 'C'].map((name, index) => ({ name, key: { index } }));
  const cells = rows.flatMap(row => columns.map(({ key }) => ({ row, column: key })));
  const names = cells.map(({ row, column }) => columns[column.index]!.name + (row.index + 1));
  const table: Partial<ITableData> = {
    rows,
    getRow: index => rows[index],
    getColumn: index => columns[index],
    getRowIndexFromKey: row => row.index,
    getColumnIndexFromColumnKey: column => column.index,
    isIndexColumnInRange: () => false,
    inBounds: ({ row, column }) => !!rows[row.index] && !!columns[column.index],
  };

  const result = { id: 'test' } as IDatabaseDataResult;
  const onResultsUpdate: Pick<IDatabaseDataSource['onResultsUpdate'], 'addHandler' | 'addPostHandler'> = {
    addHandler: vi.fn().mockReturnThis(),
    addPostHandler: vi.fn(),
  };

  const source = {
    results: [result],
    onResultsUpdate,
  } as IDatabaseDataSource;

  const view = { rowKeys: rows, has: table.inBounds } as GridViewAction;
  const action = new GridSelectAction(source, result, {} as ITableData['data'], view);

  function TestGrid() {
    const selection = useGridSelectionContext(table as ITableData, action, () => order.map(String));

    return (
      <div onMouseDownCapture={selection.captureAnchor}>
        <DataGrid
          rowCount={{ get: () => rows.length, subscribe: () => () => {} }}
          columnCount={{ get: () => columns.length, subscribe: () => () => {} }}
          getHeaderOrder={() => order}
          getHeaderHeight={() => 0}
          getHeaderPinned={() => true}
          getHeaderWidth={() => 80}
          onFocus={({ rowIdx, colIdx }) => action.focus(cells[rowIdx * columns.length + colIdx]!)}
          cellElement={{
            get: (rowIdx, colIdx, _, renderCell) =>
              renderCell({
                'data-cell': names[rowIdx * columns.length + colIdx],
                onMouseUp: event => {
                  const multiple = event.ctrlKey || event.metaKey;

                  if (!multiple && !event.shiftKey && selection.isSelected(rowIdx, colIdx)) {
                    selection.clearSelection();
                  } else {
                    selection.select({ rowIdx, colIdx }, multiple, event.shiftKey, false);
                  }
                },
              }),
            subscribe: () => () => {},
          }}
        />
      </div>
    );
  }

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    action.dispose();
    vi.unstubAllGlobals();
  });

  act(() =>
    root.render(
      <Suspense fallback={null}>
        <TestGrid />
      </Suspense>,
    ),
  );

  await act(async () => {
    await vi.dynamicImportSettled();
  });

  function cell(name: string) {
    return container.querySelector(`[data-cell="${name}"]`)!;
  }

  function click(name: string, modifiers: MouseEventInit = {}) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      act(() => {
        cell(name).dispatchEvent(new MouseEvent(type, { bubbles: true, ...modifiers }));
      });
    }
  }

  function moveDown(name: string) {
    act(() => {
      cell(name).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown', code: 'ArrowDown' }));
    });
  }

  function key(name: string) {
    return cells[names.indexOf(name)]!;
  }

  return { action, key, click, moveDown };
}

const shift = { shiftKey: true };

test('keeps the previous focus after columns are reordered', async () => {
  const { action, key, click } = await renderGrid([2, 0, 1]);

  click('A1');
  click('C2', { ctrlKey: true });
  expect(action.getSelectedElements()).toEqual([key('A1'), key('C2')]);
});

test.each(['ctrlKey', 'metaKey'] as const)('keeps the previous focus when starting a multi-selection with %s', async modifier => {
  const { action, key, click, moveDown } = await renderGrid();
  const multiple = { [modifier]: true };

  click('A1');
  expect(action.getSelectedElements()).toEqual([]);
  expect(action.getActiveElements()).toEqual([key('A1')]);

  click('B2', multiple);
  expect(action.getFocusedElement()).toEqual(key('B2'));
  expect(action.getSelectedElements()).toEqual([key('A1'), key('B2')]);

  click('C1', multiple);
  click('A1', multiple);
  expect(action.getSelectedElements()).toEqual([key('C1'), key('B2')]);

  click('A1');
  expect(action.getSelectedElements()).toEqual([]);
  expect(action.getActiveElements()).toEqual([key('A1')]);

  moveDown('A1');
  moveDown('A2');
  expect(action.getFocusedElement()).toEqual(key('A3'));

  click('A5', multiple);
  expect(action.getSelectedElements()).toEqual([key('A3'), key('A5')]);
});

test('starts a Shift range from the keyboard focus', async () => {
  const { action, key, click, moveDown } = await renderGrid();

  click('A1');
  moveDown('A1');
  moveDown('A2');
  expect(action.getFocusedElement()).toEqual(key('A3'));

  click('A5', shift);
  expect(action.getSelectedElements()).toEqual([key('A3'), key('A4'), key('A5')]);
});

test.each([
  { name: 'expands', start: 'A1', first: 'A3', last: 'A5', expected: ['A1', 'A2', 'A3', 'A4', 'A5'] },
  { name: 'shrinks', start: 'A1', first: 'A5', last: 'A3', expected: ['A1', 'A2', 'A3'] },
  { name: 'reverses', start: 'A3', first: 'A5', last: 'A1', expected: ['A1', 'A2', 'A3'] },
])('$name a Shift range from the original cell', async ({ start, first, last, expected }) => {
  const { action, click, key } = await renderGrid();

  click(start);
  click(first, shift);
  click(last, shift);
  expect(action.getSelectedElements()).toEqual(expected.map(key));
});

test('starts a new Shift range after clicking inside the selection', async () => {
  const { action, key, click } = await renderGrid();

  click('A1');
  click('A3', shift);
  click('A2');
  expect(action.getSelectedElements()).toEqual([]);

  click('A5', shift);
  expect(action.getSelectedElements()).toEqual([key('A2'), key('A3'), key('A4'), key('A5')]);
});
