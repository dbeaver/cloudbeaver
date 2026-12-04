/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

export function ServerConfigurationFeaturesSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus>
      <AdministrationSkeleton className="tw:h-80 tw:w-full tw:max-w-160" />
    </AdministrationLoadingStatus>
  );
}
