/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Skeleton } from '@dbeaver/ui-kit';

import {
  ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
} from '../AdministrationTable/ADMINISTRATION_TABLE_CONFIG.js';
import { AdministrationTable } from '../AdministrationTable/AdministrationTable.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';

export function AdministrationTableSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:h-full tw:flex-1 tw:min-h-0 tw:min-w-0">
      <AdministrationTable aria-hidden="true">
        {Array.from({ length: 8 }, (_, row) => (
          <div
            key={row}
            className="tw:grid tw:grid-cols-[2rem_min(32%,15rem)_1fr_1fr] tw:items-center tw:gap-6 tw:border-b tw:border-(--theme-background) tw:px-3 tw:first:bg-(--theme-sub-secondary)"
            style={{ height: row === 0 ? ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT : ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT }}
          >
            <Skeleton className="tw:size-4" />
            <Skeleton className={row % 2 ? 'tw:h-3 tw:w-3/4' : 'tw:h-3 tw:w-1/2'} />
            <Skeleton className="tw:h-3 tw:w-2/3 tw:max-w-44" />
            <Skeleton className="tw:h-3 tw:w-1/2 tw:max-w-32" />
          </div>
        ))}
      </AdministrationTable>
    </AdministrationLoadingStatus>
  );
}
