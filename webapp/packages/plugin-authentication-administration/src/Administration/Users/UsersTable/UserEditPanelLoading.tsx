/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AdministrationFormSkeleton } from '@cloudbeaver/core-administration/loading';
import { useService } from '@cloudbeaver/core-di';

import { UserEditLayout } from './UserEditLayout.js';
import { UsersTableOptionsPanelService } from './UsersTableOptionsPanelService.js';

export const UserEditPanelLoading = observer(function UserEditPanelLoading() {
  const usersTableOptionsPanelService = useService(UsersTableOptionsPanelService);
  const userId = usersTableOptionsPanelService.itemId ?? '';

  return (
    <UserEditLayout userId={userId} onClose={usersTableOptionsPanelService.close}>
      <AdministrationFormSkeleton withActions />
    </UserEditLayout>
  );
});
