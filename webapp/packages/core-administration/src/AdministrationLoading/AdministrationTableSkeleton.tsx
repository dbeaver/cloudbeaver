/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
} from '../AdministrationTable/ADMINISTRATION_TABLE_CONFIG.js';
import tableStyles from '../AdministrationTable/AdministrationTable.module.css';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

const ROWS = [0, 1, 2, 3, 4];

export function AdministrationTableSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:h-full tw:flex-1 tw:min-h-0">
      <div className={tableStyles['tableContainer']}>
        <div
          className="tw:grid tw:grid-cols-3 tw:items-center tw:gap-6 tw:px-3 tw:bg-(--theme-sub-secondary)"
          style={{ height: ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT }}
        >
          <AdministrationSkeleton className="tw:h-3 tw:w-1/3 tw:max-w-24" />
          <AdministrationSkeleton className="tw:h-3 tw:w-1/2 tw:max-w-24" />
          <AdministrationSkeleton className="tw:h-3 tw:w-1/3 tw:max-w-20" />
        </div>
        {ROWS.map(row => (
          <div
            key={row}
            className="tw:grid tw:grid-cols-3 tw:items-center tw:gap-6 tw:px-3 tw:border-t tw:border-(--theme-background)"
            style={{ height: ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT }}
          >
            <AdministrationSkeleton className="tw:h-3 tw:w-3/4 tw:max-w-44" />
            <AdministrationSkeleton className="tw:h-3 tw:w-1/2 tw:max-w-36" />
            <AdministrationSkeleton className="tw:h-3 tw:w-1/3 tw:max-w-24" />
          </div>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
