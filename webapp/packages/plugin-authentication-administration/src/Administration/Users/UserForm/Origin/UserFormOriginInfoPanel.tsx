/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';

import { UsersResource } from '@cloudbeaver/core-authentication';
import {
  Button,
  Select,
  ConfirmationDialog,
  Container,
  Group,
  GroupItem,
  ObjectPropertyInfoForm,
  useObservableRef,
  useResource,
  usePublicAuthProviders,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { FormMode, type TabContainerPanelComponent, useTab } from '@cloudbeaver/core-ui';

import type { UserFormProps } from '../AdministrationUserFormService.js';
import { useAdminUserOriginDetails } from './useAdminUserOriginDetails.js';

interface IState {
  selectedOrigin: string;
}

export const UserFormOriginInfoPanel: TabContainerPanelComponent<UserFormProps> = observer(function UserFormOriginInfoPanel({
  tabId,
  formState: { mode, state },
}) {
  const translate = useTranslate();
  const editing = mode === FormMode.Edit;
  const userId = state.userId;
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const localState = useObservableRef<IState>(
    () => ({
      selectedOrigin: '0',
    }),
    {
      selectedOrigin: observable.ref,
    },
    false,
  );

  const userInfoLoader = useResource(UserFormOriginInfoPanel, UsersResource, userId, {
    active: editing,
  });

  const { rows: providers } = usePublicAuthProviders(editing);

  const commonDialogService = useService(CommonDialogService);
  const notificationService = useService(NotificationService);
  const { selected } = useTab(tabId);
  const details = useAdminUserOriginDetails(session, sessionExpireService, userInfoLoader.resource, editing ? userId : null);
  const user = userInfoLoader.data;
  const allOrigins = user?.origins ?? [];
  const origins = allOrigins.filter(origin => !providers.find(provider => provider.id === origin.type)?.authHidden);
  const origin = origins[Number(localState.selectedOrigin)];
  const originDetails = origin ? (details.data?.[allOrigins.indexOf(origin)] ?? []) : [];

  if (!selected) {
    return null;
  }

  if (!origin && origins.length > 0) {
    localState.selectedOrigin = '0';
  }

  async function deleteHandler() {
    if (!session?.active || sessionExpireService.expired || !user || !origin || userId === null) {
      return;
    }

    const { type: providerId, subType, displayName: originName } = origin;
    const users = userInfoLoader.resource;
    const isCurrentOrigin = () =>
      session.active &&
      !sessionExpireService.expired &&
      users.get(userId) === user &&
      user.origins.some(origin => origin.type === providerId && origin.subType === subType);

    let deletion: ReturnType<UsersResource['captureCredentialsDeletion']> | undefined;

    try {
      deletion = users.captureCredentialsDeletion(userId, providerId, () => {
        if (!isCurrentOrigin()) {
          throw new Error('The user credentials deletion was superseded');
        }
      });

      const { status } = await commonDialogService.open(ConfirmationDialog, {
        title: 'ui_data_delete_confirmation',
        message: translate('authentication_administration_user_delete_credentials_confirmation_message', undefined, {
          originName,
          userId,
        }),
        confirmActionText: 'ui_delete',
      });

      if (status === DialogueStateResult.Rejected || !deletion.isCurrent() || !isCurrentOrigin()) {
        return;
      }

      await deletion.execute();

      if (deletion.isCurrent()) {
        notificationService.logSuccess({ title: 'authentication_administration_user_delete_credentials_success' });
      }
    } catch (exception: any) {
      if ((deletion?.isCurrent() ?? true) && isCurrentOrigin()) {
        notificationService.logException(exception, 'authentication_administration_user_delete_credentials_error');
      }
    }
  }

  return (
    <Container>
      <Group gap medium overflow>
        <Select
          state={localState}
          name="selectedOrigin"
          items={origins}
          keySelector={(o, i) => String(i)}
          valueSelector={origin => origin.displayName}
          disabled={origins.length === 0}
          tiny
        >
          {translate('authentication_administration_user_auth_method')}
        </Select>
        {origins.length === 0 && <GroupItem>{translate('authentication_administration_user_auth_methods_empty')}</GroupItem>}
        {origin && (
          <Fragment>
            <Container gap>
              <Container gap keepSize>
                <ObjectPropertyInfoForm
                  properties={originDetails}
                  emptyPlaceholder="authentication_administration_user_auth_method_no_details"
                  readOnly
                  small
                  autoHide
                />
              </Container>
            </Container>
            <GroupItem>
              <Button type="button" variant="secondary" onClick={deleteHandler}>
                {translate('ui_delete')}
              </Button>
            </GroupItem>
          </Fragment>
        )}
      </Group>
    </Container>
  );
});
