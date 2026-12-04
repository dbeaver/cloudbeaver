/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

export function SettingsAdministrationContentSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:flex-1 tw:min-h-0 tw:gap-6">
      <div className="tw:w-60 tw:min-w-0" aria-hidden="true" data-app-loading-ready />
      <div className="tw:flex tw:flex-[1_1_100%] tw:min-w-0 tw:flex-col tw:gap-4">
        <div className="tw:h-8 tw:w-full tw:max-w-sm tw:shrink-0" aria-hidden="true" data-settings-loading-filter />
        <AdministrationSkeleton className="tw:flex-1" />
      </div>
    </AdministrationLoadingStatus>
  );
}
