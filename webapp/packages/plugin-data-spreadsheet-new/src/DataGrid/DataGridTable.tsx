/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, action, reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useCallback, useLayoutEffect, useMemo, useRef, type HTMLAttributes } from 'react';

import { getComputed, TextPlaceholder, useObjectRef, useObservableRef, useTranslate } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { EventContext, EventStopPropagationFlag } from '@cloudbeaver/core-events';
import { useCaptureViewContext, useMenu } from '@cloudbeaver/core-view';
import {
  DataGrid,
  useCreateGridReactiveValue,
  type DataGridRef,
  type ICellPosition,
  type IDataGridRowRenderer,
  type IDataGridCellRenderer,
  type ICellChange,
  type DataGridCellKeyboardEvent,
} from '@cloudbeaver/plugin-data-grid';
import {
  DATA_CONTEXT_DV_PRESENTATION,
  type DatabaseDataSelectActionsData,
  DatabaseEditChangeType,
  DataViewerPresentationType,
  type IDatabaseDataModel,
  type IDataPresentationProps,
  GridDataKeysUtils,
  ResultSetDataSource,
  ResultSetSelectAction,
  getNextOrder,
  isResultSetDataModel,
  isResultSetDataSource,
  IDatabaseDataCacheAction,
  IDatabaseDataSelectAction,
  IDatabaseDataViewAction,
  IDatabaseDataConstraintAction,
  GridSelectAction,
  GridViewAction,
  ResultSetCacheAction,
  GridHistoryAction,
  type IGridEditActionData,
  type IGridDataKey,
  type IHistoryEntry,
  getKeyFromHistoryEntry,
  MENU_DV_CONTEXT_MENU,
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_SIMPLE,
  DATA_CONTEXT_DV_ACTIONS,
  DATA_CONTEXT_DV_PRESENTATION_ACTIONS,
  type IDataPresentationActions,
  isBooleanValuePresentationAvailable,
} from '@cloudbeaver/plugin-data-viewer';

import { CellRenderer } from './CellRenderer/CellRenderer.js';
import { DataGridMenuContextProvider } from './Menu/DataGridMenuContextProvider.js';
import { useDataGridMenu } from './Menu/useDataGridMenu.js';
import { ColumnDnDContext, type IColumnDnDState } from './ColumnDnDContext.js';
import { DataGridContext, type IDataGridContext } from './DataGridContext.js';
import { DataGridSelectionContext } from './DataGridSelection/DataGridSelectionContext.js';
import { useGridSelectionContext } from './DataGridSelection/useGridSelectionContext.js';
import './DataGridTable.css';
import { CellFormatter } from './Formatters/CellFormatter.js';
import { getCellFormatter } from './Formatters/getCellFormatter.js';
import { FormattingContext } from './FormattingContext.js';
import { TableDataContext } from './TableDataContext.js';
import { useGridDragging } from './useGridDragging.js';
import { useFormatting } from './useFormatting.js';
import { useGridSelectedCellsCopy } from './useGridSelectedCellsCopy.js';
import { useGridSelectedCellsPaste } from './useGridSelectedCellsPaste.js';
import { useSearchResultsCache } from './useSearchResultsCache.js';
import { useTableData } from './useTableData.js';
import { TableColumnHeader } from './TableColumnHeader/TableColumnHeader.js';
import { TableIndexColumnHeader } from './TableColumnHeader/TableIndexColumnHeader.js';
import { clsx } from '@dbeaver/ui-kit';
import type { ColumnDropSide } from './getDropSide.js';

const ROW_HEIGHT = 24;
export const HEADER_HEIGHT = 32;
export const HEADER_WITH_DESC_HEIGHT = 42;

export const DataGridTable = observer<IDataPresentationProps>(function DataGridTable({ model, actions, resultIndex, simple, className, ...rest }) {
  const translate = useTranslate();
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const dataGridDivRef = useRef<HTMLDivElement | null>(null);
  const focusedCell = useRef<ICellPosition | null>(null);
  const focusSyncRef = useRef<ICellPosition | null>(null);
  const dataGridRef = useRef<DataGridRef>(null);

  const selectionAction = model.source.getAction(resultIndex, IDatabaseDataSelectAction, GridSelectAction);
  const viewAction = model.source.getAction(resultIndex, IDatabaseDataViewAction, GridViewAction);
  const cacheAction = model.source.getAction(resultIndex, IDatabaseDataCacheAction, ResultSetCacheAction);
  const historyAction = model.source.tryGetAction(resultIndex, GridHistoryAction);

  const tableData = useTableData(model as unknown as IDatabaseDataModel<ResultSetDataSource>, resultIndex, dataGridDivRef);
  const formatting = useFormatting(tableData, cacheAction);
  const searchResultsCache = useSearchResultsCache(cacheAction);
  const getHeaderOrder = useCallback(() => (dataGridRef.current?.getColumnsOrdered() ?? []).map(col => col.key), [dataGridRef]);
  const gridSelectionContext = useGridSelectionContext(tableData, selectionAction, getHeaderOrder);

  const columnDnDState = useObservableRef<IColumnDnDState>(
    () => ({
      dropTargetColumnIndex: null,
      dropSide: null,
      isDragging: false,
      setDropTarget(columnIndex: number | null, side?: ColumnDropSide) {
        this.dropTargetColumnIndex = columnIndex;
        this.dropSide = side ?? null;
      },
      setDragging(isDragging: boolean) {
        this.isDragging = isDragging;
      },
    }),
    {
      dropTargetColumnIndex: observable.ref,
      dropSide: observable.ref,
      isDragging: observable.ref,
      setDropTarget: action.bound,
      setDragging: action.bound,
    },
    false,
  );

  function isGridInFocus(): boolean {
    const gridDiv = gridContainerRef.current;
    const focusSink = gridDiv?.querySelector('[aria-selected="true"]');

    if (!gridDiv || !focusSink) {
      return false;
    }

    const active = document.activeElement;

    return gridDiv === active || focusSink === active;
  }

  function setContainersRef(element: HTMLDivElement | null) {
    gridContainerRef.current = element;

    if (element) {
      const gridDiv = element.firstChild;

      if (gridDiv instanceof HTMLDivElement) {
        dataGridDivRef.current = gridDiv;
      } else {
        dataGridDivRef.current = null;
      }
    }
  }

  const handlers = useObjectRef(() => ({
    selectCell(pos: ICellPosition, scroll = false): void {
      if (focusedCell.current?.colIdx !== pos.colIdx || focusedCell.current?.rowIdx !== pos.rowIdx || scroll) {
        dataGridRef.current?.selectCell(pos);
      }
    },
    focusCell(key: Partial<IGridDataKey> | null, initial = false, deferred = false) {
      if ((!key?.column || !key?.row) && initial) {
        const selectedElements = selectionAction.getSelectedElements();

        if (selectedElements.length > 0) {
          key = selectedElements[0]!;
        } else {
          key = { column: viewAction.columnKeys[0], row: viewAction.rowKeys[0] };
        }

        selectionAction.focus(key as IGridDataKey);
      }

      if (!key?.column || !key?.row) {
        if (initial) {
          focusSyncRef.current = { colIdx: 0, rowIdx: -1 };
          this.selectCell(focusSyncRef.current);
        } else {
          focusSyncRef.current = null;
        }

        return;
      }

      const colIdx = tableData.getColumnIndexFromColumnKey(key.column!);
      const rowIdx = tableData.getRowIndexFromKey(key.row!);

      if (deferred) {
        if (dataGridRef.current?.selectCell({ colIdx, rowIdx }, { deferred: true })) {
          focusSyncRef.current = { colIdx, rowIdx };
        }
      } else {
        focusSyncRef.current = { colIdx, rowIdx };
        this.selectCell({ colIdx, rowIdx });
      }
    },
  }));

  const menu = useDataGridMenu({
    menu: useMenu({ menu: MENU_DV_CONTEXT_MENU }),
  });

  const spreadsheetActions = useObjectRef<IDataPresentationActions<IGridDataKey>>({
    edit(position) {
      const colIdx = tableData.getColumnIndexFromColumnKey(position.column);
      const rowIdx = tableData.getRowIndexFromKey(position.row);

      if (colIdx !== -1) {
        dataGridRef.current?.openEditor({ colIdx, rowIdx });
      }
    },
    unpinColumns(keys) {
      tableData.view.unpinColumns(keys.map(key => key.column));
      // re-select the focused cell so the highlight follows the column to its new position after reordering
      handlers.focusCell(selectionAction.getFocusedElement(), false, true);
    },
    pinColumns(keys) {
      tableData.view.pinColumns(keys.map(key => key.column));
      // re-select the focused cell so the highlight follows the column to its new position after reordering
      handlers.focusCell(selectionAction.getFocusedElement(), false, true);
    },
    isColumnPinned(key) {
      return tableData.view.isColumnPinned(key.column);
    },
    unpinAllColumns() {
      tableData.view.unpinAllColumns();
      // re-select the focused cell so the highlight follows the column to its new position after reordering
      handlers.focusCell(selectionAction.getFocusedElement(), false, true);
    },
    hasPinnedColumns() {
      return tableData.view.hasPinnedColumns();
    },
  });

  useDataContextLink(menu.menu.context, (context, id) => {
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
    context.set(DATA_CONTEXT_DV_ACTIONS, actions, id);
    context.set(DATA_CONTEXT_DV_PRESENTATION_ACTIONS, spreadsheetActions, id);
  });

  const gridSelectedCellCopy = useGridSelectedCellsCopy(tableData, selectionAction, gridSelectionContext);
  const gridSelectedCellPaste = useGridSelectedCellsPaste(tableData, selectionAction as unknown as ResultSetSelectAction);
  const { onMouseDownHandler, onMouseMoveHandler } = useGridDragging({
    onDragStart: startPosition => {
      handlers.selectCell(startPosition);
    },
    onDragOver: (startPosition, currentPosition, event) => {
      gridSelectionContext.selectRange(startPosition, currentPosition, event.ctrlKey || event.metaKey, true);
    },
    onDragEnd: (startPosition, currentPosition, event) => {
      gridSelectionContext.selectRange(startPosition, currentPosition, event.ctrlKey || event.metaKey, false);
    },
  });

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_DV_PRESENTATION, { type: DataViewerPresentationType.Data }, id);
  });

  useLayoutEffect(() => {
    function syncEditor(data: IGridEditActionData) {
      const editor = tableData.editor;

      if (data.resultId !== editor?.result.id) {
        return;
      }

      if (data.revert) {
        dataGridRef.current?.refreshSearch();
      }

      if (!data.value || data.value.length === 0 || data.type === DatabaseEditChangeType.delete) {
        return;
      }

      const key = data.value[data.value.length - 1]!.key;

      const colIdx = tableData.getColumnIndexFromColumnKey(key.column);
      const rowIdx = tableData.getRowIndexFromKey(key.row);

      if (selectionAction.isFocused(key)) {
        dataGridRef.current?.scrollToCell({ colIdx });
        return;
      }

      handlers.selectCell({ colIdx, rowIdx });
    }

    tableData.editor?.action.addHandler(syncEditor);

    function syncFocus(data: DatabaseDataSelectActionsData<Partial<IGridDataKey>>) {
      if (data.type === 'focus') {
        handlers.focusCell(data.key, false, true);
      }
    }

    selectionAction.actions.addHandler(syncFocus);

    if (!simple) {
      handlers.focusCell(selectionAction.getFocusedElement(), true);
    }

    return () => {
      tableData.editor?.action.removeHandler(syncEditor);
    };
  }, [tableData.editor, selectionAction, handlers, tableData]);

  useLayoutEffect(() => {
    if (!historyAction) {
      return;
    }

    function handleHistoryChange(entry: IHistoryEntry<unknown>) {
      dataGridRef.current?.refreshSearch();

      const key = getKeyFromHistoryEntry(entry);

      if (!key) {
        return;
      }

      const colIdx = tableData.getColumnIndexFromColumnKey(key.column);
      const rowIdx = tableData.getRowIndexFromKey(key.row);

      if (colIdx >= 0 && rowIdx >= 0) {
        handlers.selectCell({ colIdx, rowIdx }, true);
      }
    }

    historyAction.onUndo.addHandler(handleHistoryChange);
    historyAction.onRedo.addHandler(handleHistoryChange);

    return () => {
      historyAction.onUndo.removeHandler(handleHistoryChange);
      historyAction.onRedo.removeHandler(handleHistoryChange);
    };
  }, [historyAction, tableData, handlers]);

  function handleFocusChange(position: ICellPosition) {
    focusedCell.current = position;
    const columnIndex = position.colIdx;
    const rowIndex = position.rowIdx;

    if (focusSyncRef.current && focusSyncRef.current.colIdx === columnIndex && focusSyncRef.current.rowIdx === rowIndex) {
      focusSyncRef.current = null;
      return;
    }

    const column = tableData.getColumn(columnIndex);
    const row = tableData.getRow(rowIndex);

    if (column?.key && row) {
      selectionAction.focus({
        row,
        column: { ...column.key },
      });
    } else {
      selectionAction.focus(null);
    }
  }

  const handleScrollToBottom = useCallback(async () => {
    const result = model.source.getResult(resultIndex);

    if (result?.loadedFully) {
      return;
    }

    await model.requestDataPortion(0, model.countGain + model.source.count);
  }, [model, resultIndex]);

  const gridContext = useMemo<IDataGridContext>(
    () => ({
      model,
      actions,
      resultIndex,
      simple,
      isGridInFocus,
      getDataGridApi: () => dataGridRef.current,
      getContainer: () => dataGridDivRef.current,
      focus: () => dataGridRef.current?.restoreFocus(),
    }),
    [model, actions, resultIndex, simple, dataGridRef],
  );

  const columnsCount = useCreateGridReactiveValue(
    () => tableData.columns.length,
    onValueChange => reaction(() => tableData.columns.length, onValueChange),
    [tableData],
  );

  const rowsCount = useCreateGridReactiveValue(
    () => tableData.rows.length,
    onValueChange => reaction(() => tableData.rows.length, onValueChange),
    [tableData],
  );

  const headerHeight = getComputed(() => (tableData.hasDescription ? HEADER_WITH_DESC_HEIGHT : HEADER_HEIGHT));

  function getCell(rowIdx: number, colIdx: number) {
    const row = tableData.getRow(rowIdx);
    const column = tableData.getColumn(colIdx)?.key;
    const key = row && column ? { row, column } : undefined;
    const Formatter = getCellFormatter(tableData, key, formatting.formatters !== null);

    return (
      <CellFormatter>
        <Formatter rowIdx={rowIdx} colIdx={colIdx} />
      </CellFormatter>
    );
  }

  const cell = useCreateGridReactiveValue(
    getCell,
    (onValueChange, rowIdx, colIdx) => reaction(() => getCell(rowIdx, colIdx), onValueChange),
    [tableData, formatting],
  );

  function getCellText(rowIdx: number, colIdx: number) {
    const row = tableData.rows[rowIdx];
    const column = tableData.getColumn(colIdx)?.key;

    if (!row || !column) {
      return '';
    }

    return tableData.format.getText(tableData.format.get({ row, column }));
  }

  const cellText = useCreateGridReactiveValue(
    getCellText,
    (onValueChange, rowIdx, colIdx) => reaction(() => getCellText(rowIdx, colIdx), onValueChange),
    [tableData],
  );

  function getHeaderWidth(colIdx: number) {
    if (colIdx === 0) {
      return 60;
    }

    return null;
  }

  // Track pinnedColumns.size to trigger re-render when columns are pinned/unpinned
  // This ensures the component re-renders when columns are pinned/unpinned
  getComputed(() => viewAction.pinnedColumns.size);

  function getHeaderPinned(colIdx: number) {
    if (colIdx === 0) {
      return true;
    }

    const column = tableData.getColumn(colIdx);

    if (!column?.key) {
      return false;
    }

    return viewAction.isColumnPinned(column.key);
  }

  function getHeaderResizable(colIdx: number) {
    return colIdx !== 0;
  }

  function getHeaderElement(colIdx: number) {
    const column = tableData.getColumn(colIdx);

    if (!column) {
      return null;
    }

    if (tableData.isIndexColumn(column)) {
      return <TableIndexColumnHeader />;
    }

    return <TableColumnHeader colIdx={colIdx} />;
  }

  const headerElement = useCreateGridReactiveValue(
    getHeaderElement,
    (onValueChange, colIdx) => reaction(() => getHeaderElement(colIdx), onValueChange),
    [tableData],
  );

  function getCellElement(rowIdx: number, colIdx: number, props: HTMLAttributes<HTMLDivElement>, renderDefaultCell: IDataGridCellRenderer) {
    return <CellRenderer rowIdx={rowIdx} colIdx={colIdx} props={props} renderDefaultCell={renderDefaultCell} />;
  }

  const cellElement = useCreateGridReactiveValue(
    getCellElement,
    (onValueChange, rowIdx, colIdx, props, renderDefaultCell) =>
      reaction(() => getCellElement(rowIdx, colIdx, props, renderDefaultCell), onValueChange),
    [],
  );

  function getColumnSortable(colIdx: number) {
    if (!isResultSetDataModel(model)) {
      return false;
    }

    const constraintsAction = model.source.tryGetAction(resultIndex, IDatabaseDataConstraintAction);

    return (
      Boolean(tableData.getColumn(colIdx) && constraintsAction?.supported && isResultSetDataModel(model) && !model.isDisabled(resultIndex)) &&
      colIdx !== 0
    );
  }

  const columnSortable = useCreateGridReactiveValue(
    getColumnSortable,
    (onValueChange, colIdx) => reaction(() => getColumnSortable(colIdx), onValueChange),
    [tableData, model],
  );

  function getColumnSortingState(colIdx: number) {
    if (!isResultSetDataModel(model)) {
      return null;
    }

    const constraintsAction = model.source.tryGetAction(resultIndex, IDatabaseDataConstraintAction);
    const column = tableData.getColumn(colIdx)?.key;

    if (!column || !constraintsAction?.supported) {
      return null;
    }

    const resultColumn = tableData.getColumnInfo(column);

    return resultColumn ? constraintsAction?.getOrder(resultColumn.position) : null;
  }

  const columnSortingState = useCreateGridReactiveValue(
    getColumnSortingState,
    (onValueChange, colIdx) => reaction(() => getColumnSortingState(colIdx), onValueChange),
    [tableData, model],
  );

  function getRowElement(rowIdx: number, props: HTMLAttributes<HTMLDivElement>, renderDefaultRow: IDataGridRowRenderer) {
    const isFocused = getComputed(() => gridSelectionContext.getFocusedElementPosition()?.rowIdx === rowIdx);
    return renderDefaultRow({ className: clsx(props.className, isFocused && 'rdg-row-custom-highlighted') });
  }

  const rowElement = useCreateGridReactiveValue(
    getRowElement,
    (onValueChange, rowIdx, props, renderDefaultRow) => reaction(() => getRowElement(rowIdx, props, renderDefaultRow), onValueChange),
    [],
  );

  async function handleSort(colIdx: number, order: 'asc' | 'desc' | null, isMultiple: boolean) {
    const column = tableData.getColumn(colIdx)?.key;

    if (!column) {
      return;
    }

    const resultColumn = tableData.getColumnInfo(column);

    if (!resultColumn || model.isLoading()) {
      return;
    }

    const constraintsAction = model.source.tryGetAction(resultIndex, IDatabaseDataConstraintAction);
    const currentOrder = constraintsAction!.getOrder(resultColumn.position);
    const nextOrder = getNextOrder(currentOrder);
    await model.request(() => {
      constraintsAction!.setOrder(resultColumn.position, nextOrder, isMultiple);
    });
  }

  function handleCellChange(rowIdx: number, colIdx: number, value: string) {
    const row = tableData.rows[rowIdx];
    const column = tableData.getColumn(colIdx)?.key;

    if (!row || !column) {
      return;
    }

    tableData.editor?.set({ row, column }, value);
  }

  function handleCellChangeBatch(changes: ICellChange[]) {
    const updates = [];

    for (const { rowIdx, colIdx, value } of changes) {
      const row = tableData.rows[rowIdx];
      const column = tableData.getColumn(colIdx)?.key;

      if (row && column) {
        updates.push({ key: { row, column }, value });
      }
    }

    if (updates.length > 0) {
      tableData.editor?.setMany(updates);
    }
  }

  function getColumnKey(colIdx: number) {
    const column = tableData.columns[colIdx];

    if (column?.key) {
      return GridDataKeysUtils.serialize(column.key);
    }

    return `_${String(colIdx)}`;
  }

  if (!tableData.columns.length) {
    return <TextPlaceholder>{translate('data_grid_table_empty_placeholder')}</TextPlaceholder>;
  }

  function handleCellKeyDown(_: ICellPosition, event: DataGridCellKeyboardEvent): void {
    handleCopyPaste(event);

    const cell = selectionAction.getFocusedElement();

    if (EventContext.has(event, EventStopPropagationFlag) || model.isReadonly(resultIndex) || !cell) {
      return;
    }

    switch (event.code) {
      case 'KeyR':
      case 'Escape':
      case 'Delete':
        event.preventGridDefault();
    }
  }

  function handleCopyPaste(event: DataGridCellKeyboardEvent) {
    const readonly = model.isReadonly(resultIndex);
    gridSelectedCellCopy.onKeydownHandler(event);

    if (!readonly) {
      gridSelectedCellPaste.onKeydownHandler(event);
    }
  }

  function isCellEditable(rowIdx: number, colIdx: number): boolean {
    const row = tableData.rows[rowIdx];
    const column = tableData.getColumn(colIdx)?.key;

    if (!row || !column) {
      return false;
    }

    const key: IGridDataKey = { row, column };

    const editable = tableData.isCellEditable(key);
    const holder = tableData.getCellHolder(key);
    const resultColumn = tableData.getColumnInfo(key.column);

    if (resultColumn) {
      return editable && !isBooleanValuePresentationAvailable(holder.value, resultColumn);
    }

    return editable;
  }

  return (
    <ColumnDnDContext.Provider value={columnDnDState}>
      <DataGridContext.Provider value={gridContext}>
        <DataGridSelectionContext.Provider value={gridSelectionContext}>
          <TableDataContext.Provider value={tableData}>
            <FormattingContext.Provider value={formatting}>
              <DataGridMenuContextProvider menu={menu}>
                <div
                  ref={setContainersRef}
                  tabIndex={-1}
                  {...rest}
                  className={clsx('data-grid__container', 'theme-typography--caption', className)}
                  onMouseDownCapture={event => {
                    if (event.button === 0 && (event.ctrlKey || event.metaKey || event.shiftKey)) {
                      gridSelectionContext.ensureSelectionAnchor();
                    }
                  }}
                  onMouseDown={onMouseDownHandler}
                  onMouseMove={onMouseMoveHandler}
                >
                  <DataGrid
                    ref={dataGridRef}
                    className={clsx('data-grid__grid', className)}
                    cell={cell}
                    cellText={cellText}
                    cellElement={cellElement}
                    rowElement={rowElement}
                    getCellEditable={isCellEditable}
                    headerElement={headerElement}
                    getHeaderHeight={() => headerHeight}
                    getHeaderWidth={getHeaderWidth}
                    getHeaderPinned={getHeaderPinned}
                    getHeaderResizable={getHeaderResizable}
                    getRowHeight={() => ROW_HEIGHT}
                    getColumnKey={getColumnKey}
                    columnCount={columnsCount}
                    rowCount={rowsCount}
                    columnSortable={columnSortable}
                    columnSortingState={columnSortingState}
                    getRowId={rowIdx => (tableData.rows[rowIdx] ? GridDataKeysUtils.serialize(tableData.rows[rowIdx]) : '')}
                    search={{
                      isEnabled: true,
                      isReadOnly:
                        model.isReadonly(resultIndex) || !(isResultSetDataSource(model.source) && model.source.hasElementIdentifier(resultIndex)),
                      storage: searchResultsCache,
                    }}
                    columnSortingMultiple
                    onFocus={handleFocusChange}
                    onScrollToBottom={handleScrollToBottom}
                    onColumnSort={handleSort}
                    onCellChange={handleCellChange}
                    onCellChangeBatch={handleCellChangeBatch}
                    onCellKeyDown={handleCellKeyDown}
                    onHeaderKeyDown={handleCopyPaste}
                  />
                </div>
              </DataGridMenuContextProvider>
            </FormattingContext.Provider>
          </TableDataContext.Provider>
        </DataGridSelectionContext.Provider>
      </DataGridContext.Provider>
    </ColumnDnDContext.Provider>
  );
});
