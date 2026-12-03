/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

const GROUPS = [0, 1, 2, 3, 4, 5, 6, 7];
const SECTIONS = [0, 1, 2];
const FIELDS = [0, 1];

export function SettingsAdministrationContentSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:flex-1 tw:min-h-0 tw:gap-6 tw:overflow-hidden">
      <div className="tw:w-60 tw:min-w-0 tw:rounded-sm tw:bg-(--theme-surface) tw:py-1" data-app-loading-ready>
        {GROUPS.map(group => (
          <div key={group} className="tw:flex tw:h-6 tw:items-center tw:px-7">
            <AdministrationSkeleton className="tw:h-3 tw:w-24 tw:max-w-full" />
          </div>
        ))}
      </div>
      <div className="tw:flex tw:flex-[1_1_100%] tw:min-w-0 tw:flex-col tw:gap-4">
        <div className="tw:w-full tw:max-w-sm tw:shrink-0" data-settings-loading-filter>
          <AdministrationSkeleton className="tw:h-8 tw:w-full" />
        </div>
        <div className="tw:flex tw:flex-1 tw:flex-col tw:gap-10 tw:min-h-0 tw:overflow-hidden tw:rounded-sm tw:bg-(--theme-surface) tw:p-6">
          {SECTIONS.map(section => (
            <div key={section} className="tw:flex tw:flex-col tw:gap-5">
              <AdministrationSkeleton className="tw:h-4 tw:w-24" />
              {FIELDS.map(field => (
                <div key={field} className="tw:flex tw:w-full tw:max-w-[390px] tw:flex-col tw:gap-2">
                  <AdministrationSkeleton className="tw:h-4 tw:w-24" />
                  <AdministrationSkeleton className="tw:h-8 tw:w-full" />
                  <AdministrationSkeleton className="tw:h-3 tw:w-48 tw:max-w-full" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </AdministrationLoadingStatus>
  );
}
