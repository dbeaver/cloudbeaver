/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Card } from '@cloudbeaver/core-blocks';

import { ServerConfigurationInfoLayout } from './ServerConfigurationInfoLayout.js';

export function ServerConfigurationInfoSkeleton(): React.JSX.Element {
  return (
    <ServerConfigurationInfoLayout>
      <Card>
        <AdministrationLoadingStatus className="tw:flex tw:flex-col tw:gap-6 tw:p-6">
          <div className="tw:flex tw:flex-col tw:gap-2.5">
            <div className="tw:flex tw:h-6 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-24" />
            </div>
            <AdministrationSkeleton className="tw:h-8 tw:w-full" />
          </div>
          <div className="tw:flex tw:flex-col tw:gap-2.5">
            <div className="tw:flex tw:h-6 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-36" />
            </div>
            <AdministrationSkeleton className="tw:h-[73px] tw:w-full" />
            <AdministrationSkeleton className="tw:h-3 tw:w-full" />
            <AdministrationSkeleton className="tw:mb-1 tw:h-3 tw:w-2/3" />
          </div>
          <div className="tw:flex tw:flex-col tw:gap-2.5">
            <div className="tw:flex tw:h-6 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-36" />
            </div>
            <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-[210px]" />
          </div>
          <div className="tw:flex tw:flex-col tw:gap-2.5">
            <AdministrationSkeleton className="tw:h-6 tw:w-52" />
            <AdministrationSkeleton className="tw:h-3 tw:w-full" />
            <AdministrationSkeleton className="tw:h-3 tw:w-2/3" />
            <AdministrationSkeleton className="tw:mb-1 tw:h-3 tw:w-52" />
          </div>
        </AdministrationLoadingStatus>
      </Card>
    </ServerConfigurationInfoLayout>
  );
}
