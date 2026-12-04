/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

export function AuthenticationProvidersSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus>
      <AdministrationSkeleton className="tw:mt-14 tw:h-64 tw:w-full" />
    </AdministrationLoadingStatus>
  );
}
