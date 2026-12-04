/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AdministrationFormSkeleton } from '@cloudbeaver/core-administration/loading';
import { ConfirmationDialog, Loader, type TableItemExpandProps, useExecutor } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { FormMode } from '@cloudbeaver/core-ui';

import { AdministrationUserForm } from '../UserForm/AdministrationUserForm.js';
import { useAdministrationUserFormState } from './useAdministrationUserFormState.js';
import { UserEditLayout } from './UserEditLayout.js';
import { UsersTableOptionsPanelService } from './UsersTableOptionsPanelService.js';

export const UserEdit = observer<TableItemExpandProps<string>>(function UserEdit({ item, onClose }) {
  const usersTableOptionsPanelService = useService(UsersTableOptionsPanelService);
  const commonDialogService = useService(CommonDialogService);
  const state = useAdministrationUserFormState(item, state => state.setMode(FormMode.Edit));

  useExecutor({
    executor: usersTableOptionsPanelService.onClose,
    handlers: [
      async function closeHandler(event, contexts) {
        if (state.isChanged && event === 'before') {
          const { status } = await commonDialogService.open(ConfirmationDialog, {
            title: 'ui_discard_changes',
            message: 'ui_discard_changes_message',
            confirmActionText: 'ui_discard',
            cancelActionText: 'ui_keep_editing',
          });

          if (status === DialogueStateResult.Rejected) {
            ExecutorInterrupter.interrupt(contexts);
          }
        }
      },
    ],
  });

  return (
    <UserEditLayout userId={item} onClose={usersTableOptionsPanelService.close}>
      <Loader fallback={<AdministrationFormSkeleton withActions />} suspense>
        <AdministrationUserForm state={state} onClose={onClose} />
      </Loader>
    </UserEditLayout>
  );
});
