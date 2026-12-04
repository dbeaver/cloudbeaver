/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration';

export function SettingsAdministrationContentSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:flex-1">
      <AdministrationSkeleton className="tw:flex-1" />
    </AdministrationLoadingStatus>
  );
}
