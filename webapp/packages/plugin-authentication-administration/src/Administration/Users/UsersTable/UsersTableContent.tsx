/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AuthRolesResource } from '@cloudbeaver/core-authentication';
import { useResource } from '@cloudbeaver/core-blocks';
import { Spinner } from '@dbeaver/ui-kit';

import type { useUsersTable } from './useUsersTable.js';
import { UsersTable } from './UsersTable.js';

interface Props {
  table: ReturnType<typeof useUsersTable>;
  isManageable: boolean;
}

export const UsersTableContent = observer<Props>(function UsersTableContent({ table, isManageable }) {
  const authRolesResource = useResource(UsersTableContent, AuthRolesResource, undefined);
  const displayAuthRole = authRolesResource.data.length > 0;

  return (
    <>
      <UsersTable users={table.users} isManageable={isManageable} displayAuthRole={displayAuthRole} onLoadMore={table.loadMore} />
      <Spinner className="tw:absolute tw:bottom-4 tw:right-8" active={table.loadableState.isLoading()} />
    </>
  );
});
