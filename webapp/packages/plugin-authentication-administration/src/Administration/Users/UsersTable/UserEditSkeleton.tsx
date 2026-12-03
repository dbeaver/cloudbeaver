/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

const TAB_WIDTHS = ['tw:w-8', 'tw:w-24', 'tw:w-32'];
const FORM_GROUPS = [
  { key: 'credentials', rows: ['tw:w-20', 'tw:w-28', 'tw:w-32'] },
  { key: 'status', rows: ['tw:w-16', 'tw:w-20'] },
  { key: 'parameters', rows: ['tw:w-20', 'tw:w-24'] },
];

export function UserEditSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:min-w-0 tw:flex-col tw:overflow-auto">
      <div className="tw:flex tw:h-16 tw:shrink-0 tw:items-end tw:justify-between tw:gap-4 tw:border-b-2 tw:border-(--theme-background)">
        <div className="tw:flex tw:items-center tw:gap-8 tw:px-4 tw:pb-3">
          {TAB_WIDTHS.map(width => (
            <AdministrationSkeleton key={width} className={`tw:h-3 ${width}`} />
          ))}
        </div>
        <div className="tw:flex tw:shrink-0 tw:gap-4 tw:pb-3">
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
        </div>
      </div>
      <div className="tw:mt-4 tw:grid tw:grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] tw:gap-12 tw:px-6 tw:pt-7 tw:pb-6">
        {FORM_GROUPS.map(group => (
          <div key={group.key} className="tw:flex tw:flex-col tw:gap-7">
            <AdministrationSkeleton className="tw:mb-1 tw:h-3 tw:w-24" />
            {group.rows.map(width => (
              <div key={width} className="tw:flex tw:flex-col tw:gap-[18px]">
                <AdministrationSkeleton className={`tw:h-3 ${width}`} />
                <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-[210px]" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
