/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAuthenticationAdministration, useExecutor, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';

import { observer } from 'mobx-react-lite';

import { useService } from '@cloudbeaver/core-di';

import { UserEdit } from './UserEdit.js';
import { UsersTableOptionsPanelService } from './UsersTableOptionsPanelService.js';

export const UsersTableOptionsPanel = observer(function UsersTableOptionsPanel() {
  const translate = useTranslate();
  const usersTableOptionsPanelService = useService(UsersTableOptionsPanelService);

  const { users } = useAuthenticationAdministration();
  useExecutor({
    executor: users.onItemDelete,
    handlers: [
      function closeDeletedUser(id) {
        if (id === usersTableOptionsPanelService.itemId) {
          usersTableOptionsPanelService.close();
        }
      },
    ],
  });

  if (!usersTableOptionsPanelService.itemId) {
    return <TextPlaceholder>{translate('ui_not_found')}</TextPlaceholder>;
  }

  return <UserEdit item={usersTableOptionsPanelService.itemId} onClose={usersTableOptionsPanelService.close} />;
});
