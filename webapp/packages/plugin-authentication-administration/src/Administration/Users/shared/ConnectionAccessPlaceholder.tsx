/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Alert, Translate } from '@cloudbeaver/core-blocks';
import { GrantManagementTableSkeleton } from '@cloudbeaver/plugin-data-grid/loading';

export function ConnectionAccessPlaceholder({ fullAccess }: { fullAccess: boolean }): React.JSX.Element {
  if (!fullAccess) {
    return <GrantManagementTableSkeleton />;
  }

  return (
    <Alert className="tw:h-max">
      <Translate token="connections_connection_access_admin_info" />
    </Alert>
  );
}
