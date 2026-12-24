/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useState } from 'react';

import {
  type IScrollState,
  Link,
  s,
  TextPlaceholder,
  useControlledScroll,
  useExecutor,
  useS,
  useTable,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type DBObject, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { useTabLocalState } from '@cloudbeaver/core-ui';
import { DataGrid, useCellCopy, useCreateGridReactiveValue } from '@cloudbeaver/plugin-data-grid';
import { getObjectPropertyDisplayValue, getObjectPropertyType, getObjectPropertyValue } from '@cloudbeaver/core-sdk';
import { CheckboxIndicator } from '@dbeaver/ui-kit';
import { useNode } from '@cloudbeaver/plugin-navigation-tree';

import { ObjectPropertyTableFooter } from '../ObjectPropertyTableFooter.js';
import classes from './Table.module.css';
import { FilteredTablePlaceholder } from './FilteredTablePlaceholder.js';
import { ObjectMenuCell } from './ObjectMenuCell.js';
import { SelectorFormatter } from './Columns/ColumnSelect/SelectorFormatter.js';
import { createConnectionParam, useConnectionTypeColor } from '@cloudbeaver/core-connections';

export interface ITableProps {
  objects: DBObject[];
  hasNextPage: boolean;
  objectId: string;
  loadMore: () => void;
}

export const Table = observer<ITableProps>(function Table({ objects, hasNextPage, objectId, loadMore }) {
  const styles = useS(classes);
  const cellCopy = useCellCopy();
  const navTreeResource = useService(NavTreeResource);

  const [tableContainer, setTableContainerRef] = useState<HTMLDivElement | null>(null);
  const translate = useTranslate();

  const tableState = useTable();
  const tabLocalState = useTabLocalState<IScrollState>(() => ({ scrollTop: 0, scrollLeft: 0 }));
  const { node } = useNode(objectId);

  const scrollBox = tableContainer?.querySelector<HTMLDivElement>('[role="grid"]') ?? null;
  useControlledScroll(scrollBox, tabLocalState);

  const baseObject = objects.slice().sort((a, b) => (b.object?.properties?.length || 0) - (a.object?.properties?.length || 0));

  const columns = baseObject[0]?.object?.properties ?? [];

  useExecutor({
    executor: navTreeResource.onItemDelete,
    handlers: [
      function handleNodeDelete(nodeId) {
        tableState.unselect(nodeId);
      },
    ],
  });

  useExecutor({
    executor: navTreeResource.onDataOutdated,
    handlers: [
      function handleFolderRefresh(key) {
        if (navTreeResource.isIntersect(key, objectId)) {
          tableState.unselect();
        }
      },
    ],
  });

  const columnCount = useCreateGridReactiveValue(
    () => columns.length + 1,
    onValueChange => reaction(() => columns.length + 1, onValueChange),
    [columns],
  );

  const rowCount = useCreateGridReactiveValue(
    () => objects.length,
    onValueChange => reaction(() => objects.length, onValueChange),
    [objects],
  );

  function getCell(rowIdx: number, colIdx: number) {
    colIdx--;

    if (colIdx === -1) {
      return <SelectorFormatter object={objects[rowIdx]!} tableState={tableState} />;
    }

    if (colIdx === 0) {
      return <ObjectMenuCell object={objects[rowIdx]!} />;
    }

    const property = objects[rowIdx]?.object?.properties?.[colIdx];

    if (property) {
      const type = getObjectPropertyType(property);

      if (type === 'checkbox') {
        const value = getObjectPropertyValue(property);
        return (
          <div className={s(styles, { boolean: true })}>
            <CheckboxIndicator size="small" checked={value} />
          </div>
        );
      }

      return getObjectPropertyDisplayValue(property);
    }

    return '';
  }

  const cell = useCreateGridReactiveValue(getCell, (onValueChange, rowIdx, colIdx) => reaction(() => getCell(rowIdx, colIdx), onValueChange), [
    objects,
    tableState,
  ]);

  function getCellTooltip(rowIdx: number, colIdx: number) {
    colIdx--;
    const property = objects[rowIdx]?.object?.properties?.[colIdx];

    return property ? getObjectPropertyDisplayValue(property) : '';
  }

  const cellTooltip = useCreateGridReactiveValue(
    getCellTooltip,
    (onValueChange, rowIdx, colIdx) => reaction(() => getCellTooltip(rowIdx, colIdx), onValueChange),
    [objects],
  );

  function getHeaderWidth(colIdx: number) {
    if (colIdx === 0) {
      return 40;
    }

    return null;
  }

  function getHeaderText(colIdx: number) {
    colIdx--;

    if (colIdx < 0) {
      return '';
    }

    return columns[colIdx]?.displayName ?? '';
  }

  const headerText = useCreateGridReactiveValue(getHeaderText, (onValueChange, colIdx) => reaction(() => getHeaderText(colIdx), onValueChange), [
    columns,
  ]);

  function getHeaderResizable(colIdx: number) {
    return colIdx !== 0;
  }

  const connectionKey = node?.objectId && node.projectId ? createConnectionParam(node.projectId, node.objectId) : undefined;
  const typeColor = useConnectionTypeColor(connectionKey);

  if (!node) {
    return null;
  }

  const placeholder =
    node.filtered && !hasNextPage ? (
      <FilteredTablePlaceholder folder={node} />
    ) : (
      <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>
    );

  return (
    <div ref={setTableContainerRef} className={s(styles, { container: true })}>
      {objects.length === 0 ? (
        placeholder
      ) : (
        <DataGrid
          className={s(styles, { dataGrid: true })}
          cell={cell}
          cellTooltip={cellTooltip}
          getHeaderWidth={getHeaderWidth}
          getHeaderResizable={getHeaderResizable}
          columnCount={columnCount}
          headerText={headerText}
          getRowHeight={() => 40}
          rowCount={rowCount}
          onScrollToBottom={loadMore}
          onCellKeyDown={cellCopy.handleKeyDown}
        />
      )}
      {hasNextPage && (
        <div className={s(styles, { info: true })}>
          <Link title={translate('app_navigationTree_limited', undefined, { limit: navTreeResource.childrenLimit })} onClick={loadMore}>
            {translate('ui_load_more')}
          </Link>
        </div>
      )}
      <ObjectPropertyTableFooter
        nodeId={node.uri}
        className={s(styles, { objectPropertyTableFooter: true })}
        state={tableState}
        style={{ background: typeColor }}
      />
    </div>
  );
});
