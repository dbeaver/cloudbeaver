/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  AdministrationPageContent,
  AdministrationPageLayout,
  AdministrationPageNavigation,
  AdministrationSkeleton,
} from '@cloudbeaver/core-administration';

import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';
import { ServerConfigurationPageHeader } from './ServerConfigurationPageHeader.js';

export function ServerConfigurationPageSkeleton({ configurationWizard }: { configurationWizard: boolean }): React.JSX.Element {
  return (
    <AdministrationPageLayout>
      <ServerConfigurationPageHeader configurationWizard={configurationWizard} />
      <AdministrationPageNavigation>
        <div className="tw:flex tw:h-11 tw:items-center tw:gap-6 tw:overflow-hidden" aria-hidden="true">
          <AdministrationSkeleton className="tw:h-4 tw:w-36" />
          <AdministrationSkeleton className="tw:h-4 tw:w-16" />
          <AdministrationSkeleton className="tw:h-4 tw:w-28" />
        </div>
      </AdministrationPageNavigation>
      <AdministrationPageContent>
        <ServerConfigurationInfoSkeleton />
      </AdministrationPageContent>
    </AdministrationPageLayout>
  );
}
