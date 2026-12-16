/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionSectionWrapper } from '@cloudbeaver/plugin-connections';
import { GrantManagementTableSkeleton } from '@cloudbeaver/plugin-data-grid';

export function ConnectionAccessTableSkeleton(): React.JSX.Element {
  return (
    <div className="tw:flex tw:flex-1 tw:overflow-auto">
      <ConnectionSectionWrapper>
        <GrantManagementTableSkeleton />
      </ConnectionSectionWrapper>
    </div>
  );
}
