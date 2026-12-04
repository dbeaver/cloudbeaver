/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationPageContent, AdministrationPageLayout, AdministrationPageNavigation } from '@cloudbeaver/core-administration';

import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';
import { ServerConfigurationPageHeader } from './ServerConfigurationPageHeader.js';

export function ServerConfigurationPageSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageLayout>
      <ServerConfigurationPageHeader />
      <AdministrationPageNavigation>
        <div className="tw:h-11" aria-hidden="true" />
      </AdministrationPageNavigation>
      <AdministrationPageContent>
        <ServerConfigurationInfoSkeleton />
      </AdministrationPageContent>
    </AdministrationPageLayout>
  );
}
