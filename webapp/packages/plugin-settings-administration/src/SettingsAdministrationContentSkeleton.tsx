/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationFormSkeleton, AdministrationSkeleton } from '@cloudbeaver/core-administration';

export function SettingsAdministrationContentSkeleton(): React.JSX.Element {
  return (
    <div className="tw:flex tw:flex-1 tw:min-h-0 tw:gap-6">
      <div className="tw:w-60 tw:min-w-0 tw:rounded-sm tw:bg-(--theme-surface) tw:pt-3" aria-hidden="true">
        <AdministrationSkeleton className="tw:ml-5 tw:h-3 tw:w-20 tw:max-w-full" />
        <AdministrationSkeleton className="tw:mt-3 tw:ml-5 tw:h-3 tw:w-16 tw:max-w-full" />
      </div>
      <div className="tw:flex tw:flex-[1_1_100%] tw:min-w-0 tw:flex-col tw:gap-4">
        <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-sm tw:shrink-0" />
        <div className="tw:flex tw:flex-1 tw:rounded-sm tw:bg-(--theme-surface)">
          <AdministrationFormSkeleton />
        </div>
      </div>
    </div>
  );
}
