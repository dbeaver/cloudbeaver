/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationTable } from '../AdministrationTable/AdministrationTable.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

export function AdministrationTableSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:h-full tw:flex-1 tw:min-h-0 tw:min-w-0">
      <AdministrationTable>
        <AdministrationSkeleton className="tw:h-full tw:rounded-none" />
      </AdministrationTable>
    </AdministrationLoadingStatus>
  );
}
