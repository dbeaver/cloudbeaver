/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { act, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';

import { DataGrid } from '@cloudbeaver/plugin-data-grid';
import { GridSelectAction, type GridViewAction, type IDatabaseDataResult, type IDatabaseDataSource } from '@cloudbeaver/plugin-data-viewer';

import type { ITableData } from '../TableDataContext.js';
import { useGridSelectionContext } from './useGridSelectionContext.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each(['ctrlKey', 'metaKey'] as const)('keeps the previous focus when starting a multi-selection with %s', async modifier => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

  const row = { index: 0, subIndex: 0 };
  const cells = [0, 1, 2].map(index => ({ row, column: { index } }));
  const table: Pick<ITableData, 'getRow' | 'getColumn' | 'isIndexColumn' | 'inBounds'> = {
    getRow: () => row,
    getColumn: (index: number) => ({ key: cells[index]!.column }),
    isIndexColumn: () => false,
    inBounds: () => true,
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

  const view = { rowKeys: [row], has: table.inBounds } as GridViewAction;
  const action = new GridSelectAction(source, result, {} as ITableData['data'], view);

  function TestGrid() {
    const selection = useGridSelectionContext(table as ITableData, action, () => ['0', '1', '2']);

    return (
      <DataGrid
        rowCount={{ get: () => 1, subscribe: () => () => {} }}
        columnCount={{ get: () => cells.length, subscribe: () => () => {} }}
        getHeaderPinned={() => true}
        getHeaderWidth={() => 80}
        onFocus={({ colIdx }) => action.focus(cells[colIdx]!)}
        cellElement={{
          get: (rowIdx, colIdx, _, renderCell) =>
            renderCell({
              onMouseDown: event => selection.handleCellMouseDown(cells[colIdx], event),
              onMouseUp: event => selection.select({ rowIdx, colIdx }, event.ctrlKey || event.metaKey, event.shiftKey, false),
            }),
          subscribe: () => () => {},
        }}
      />
    );
  }

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  function click(index: number, modified = false) {
    const cell = container.querySelectorAll('[role="gridcell"]')[index]!;

    for (const type of ['mousedown', 'mouseup', 'click']) {
      act(() => {
        cell.dispatchEvent(new MouseEvent(type, { bubbles: true, [modifier]: modified }));
      });
    }
  }

  try {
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

    click(0);
    expect(action.getSelectedElements()).toEqual([]);
    expect(action.getActiveElements()).toEqual([cells[0]]);

    click(1, true);
    expect(action.getFocusedElement()).toEqual(cells[1]);
    expect(action.getSelectedElements()).toEqual([cells[0], cells[1]]);

    click(2, true);
    click(0, true);
    expect(action.getSelectedElements()).toEqual([cells[1], cells[2]]);

    click(0);
    expect(action.getSelectedElements()).toEqual([]);
    expect(action.getActiveElements()).toEqual([cells[0]]);

    action.focus(cells[1]!);
    click(2, true);
    expect(action.getSelectedElements()).toEqual([cells[1], cells[2]]);
  } finally {
    act(() => root.unmount());
    container.remove();
    action.dispose();
  }
});
