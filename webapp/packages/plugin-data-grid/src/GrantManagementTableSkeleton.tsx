/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationTableSkeleton } from '@cloudbeaver/core-administration/loading';

import { GrantManagementTableLayout } from './GrantManagementTableLayout.js';

export function GrantManagementTableSkeleton(): React.JSX.Element {
  return (
    <GrantManagementTableLayout>
      <AdministrationTableSkeleton />
    </GrantManagementTableLayout>
  );
}
