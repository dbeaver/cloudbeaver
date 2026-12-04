/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Translate } from '@cloudbeaver/core-blocks';

import { AdministrationTable } from '../AdministrationTable/AdministrationTable.js';
import {
  ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH,
} from '../AdministrationTable/ADMINISTRATION_TABLE_CONFIG.js';
import type { IAdministrationTableColumn } from '../AdministrationTable/IAdministrationTableColumn.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

type Column = Pick<IAdministrationTableColumn, 'key' | 'width' | 'minWidth'> & Partial<Pick<IAdministrationTableColumn, 'label'>>;

interface Props {
  columns: readonly Column[];
  selection?: boolean;
  headerHeight?: number;
  rowHeight?: number;
}

const SELECTION_COLUMN: Column = { key: 'selection', width: ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH };
const ROWS = [0, 1, 2, 3, 4];

export function AdministrationTableSkeleton({
  columns,
  selection,
  headerHeight = ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  rowHeight = ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
}: Props): React.JSX.Element {
  const displayedColumns = selection ? [SELECTION_COLUMN, ...columns] : columns;
  const gridTemplateColumns = displayedColumns
    .map(({ width }) => {
      if (typeof width === 'number') {
        return `${width}px`;
      }

      return !width || width === 'auto' ? 'minmax(min-content, auto)' : width;
    })
    .join(' ');

  return (
    <AdministrationLoadingStatus className="tw:flex tw:h-full tw:flex-1 tw:min-h-0 tw:min-w-0">
      <AdministrationTable>
        <div aria-hidden="true" className="tw:grid" style={{ gridTemplateColumns }}>
          <div className="tw:col-span-full tw:grid tw:grid-cols-subgrid tw:bg-(--theme-sub-secondary)" style={{ height: headerHeight }}>
            {displayedColumns.map(({ key, label, width, minWidth = 26 }) => (
              <div
                key={key}
                className="tw:relative tw:flex tw:items-center tw:overflow-hidden tw:px-3"
                style={{ minWidth: width === undefined || width === 'auto' ? minWidth : undefined }}
              >
                {label && (
                  <span className="tw:invisible tw:shrink-0 tw:text-sm tw:font-semibold tw:whitespace-nowrap">
                    <Translate token={label} />
                  </span>
                )}
                <AdministrationSkeleton className="tw:absolute tw:h-3 tw:w-3/5 tw:max-w-24" />
              </div>
            ))}
          </div>
          {ROWS.map(row => (
            <div
              key={row}
              className="tw:col-span-full tw:grid tw:grid-cols-subgrid tw:items-center tw:border-t tw:border-(--theme-background)"
              style={{ height: rowHeight }}
            >
              {displayedColumns.map(column => (
                <div key={column.key} className="tw:min-w-0 tw:px-3">
                  <AdministrationSkeleton className="tw:h-3 tw:w-4/5 tw:max-w-44" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </AdministrationTable>
    </AdministrationLoadingStatus>
  );
}
