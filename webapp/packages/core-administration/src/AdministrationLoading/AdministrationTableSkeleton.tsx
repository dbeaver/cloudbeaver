/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationTable } from '../AdministrationTable/AdministrationTable.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

export function AdministrationTableSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:h-full tw:flex-1 tw:min-h-0 tw:min-w-0">
      <AdministrationTable>
        <div
          className="tw:grid tw:h-11 tw:grid-cols-2 tw:items-center tw:gap-6 tw:border-b tw:border-(--theme-background) tw:bg-(--theme-sub-secondary) tw:px-3"
          aria-hidden="true"
        >
          <AdministrationSkeleton className="tw:h-2.5 tw:w-20 tw:max-w-full" />
          <AdministrationSkeleton className="tw:h-2.5 tw:w-24 tw:max-w-full" />
        </div>
        <div className="tw:flex tw:h-11 tw:items-center tw:border-b tw:border-(--theme-background) tw:px-3" aria-hidden="true">
          <AdministrationSkeleton className="tw:h-2.5 tw:w-40 tw:opacity-60" />
        </div>
        <div className="tw:flex tw:h-11 tw:items-center tw:border-b tw:border-(--theme-background) tw:px-3" aria-hidden="true">
          <AdministrationSkeleton className="tw:h-2.5 tw:w-28 tw:opacity-60" />
        </div>
      </AdministrationTable>
    </AdministrationLoadingStatus>
  );
}
