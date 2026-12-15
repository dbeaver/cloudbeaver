/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AdministrationFormSkeleton } from '@cloudbeaver/core-administration';
import { Button, Container, Form, Loader, s, StatusMessage, useAutoLoad, useFocus, useForm, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { FormMode, type IFormState, TabList, TabPanelList, TabsState } from '@cloudbeaver/core-ui';
import { getFirstException, getLoaderState } from '@cloudbeaver/core-utils';
import { EAdminPermission } from '@cloudbeaver/core-root';

import { ConnectionAccessPlaceholder } from '../shared/ConnectionAccessPlaceholder.js';
import style from './AdministrationUserForm.module.css';
import { AdministrationUserFormDeleteButton } from './AdministrationUserFormDeleteButton.js';
import { AdministrationUserFormService, type IUserFormState } from './AdministrationUserFormService.js';
import { getUserFormInfoPart } from './Info/getUserFormInfoPart.js';

const detailsLoading = <AdministrationFormSkeleton />;

interface Props {
  state: IFormState<IUserFormState>;
  onClose: () => void;
}

export const AdministrationUserForm = observer<Props>(function AdministrationUserForm({ state, onClose }) {
  const userFormInfoPart = getUserFormInfoPart(state);
  const styles = useS(style);
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  const administrationUserFormService = useService(AdministrationUserFormService);

  const editing = state.mode === FormMode.Edit;
  const loadError = userFormInfoPart.isError() && !state.isChanged;
  const waitingForInfo = !userFormInfoPart.isLoaded() || loadError;

  useAutoLoad(AdministrationUserForm, userFormInfoPart.promise ? [] : userFormInfoPart);

  const [focusedRef] = useFocus<HTMLFormElement>({ focusFirstChild: true });

  const form = useForm({
    async onSubmit() {
      const mode = state.mode;
      const saved = await state.save();

      if (saved) {
        if (mode === FormMode.Create) {
          onClose();
          notificationService.logSuccess({ title: 'authentication_administration_user_created', message: userFormInfoPart.state.userId });
        } else {
          notificationService.logSuccess({ title: 'authentication_administration_user_updated', message: userFormInfoPart.state.userId });
        }
      } else {
        if (state.mode === FormMode.Create) {
          // user not created
          notificationService.logError({ title: 'authentication_administration_user_create_failed' });
        } else {
          // user created but not all data saved correctly
          if (mode === FormMode.Create) {
            notificationService.logSuccess({ title: 'authentication_administration_user_created', message: userFormInfoPart.state.userId });
          }

          notificationService.logError({ title: 'authentication_administration_user_update_failed' });
        }
      }
    },
  });

  function getTabLoadingSlot(tabId: string) {
    if (tabId === 'connections_access') {
      return <ConnectionAccessPlaceholder fullAccess={userFormInfoPart.state.teams.includes(EAdminPermission.admin)} />;
    }

    return detailsLoading;
  }

  return (
    <Form ref={waitingForInfo ? undefined : focusedRef} context={form} disabled={!waitingForInfo && state.isDisabled} contents>
      <TabsState container={administrationUserFormService.parts} localState={state.parts} formState={state}>
        <Container noWrap vertical>
          <Container className={s(styles, { header: true })} gap keepSize noWrap>
            <Container className="tw:min-w-0" fill>
              <StatusMessage
                className={s(styles, { statusMessage: true })}
                exception={loadError ? null : getFirstException(userFormInfoPart.exception)}
                type={state.statusType}
                message={state.statusMessage}
              />
              <TabList className="tw:overflow-x-auto" disabled={waitingForInfo} underline big />
            </Container>
            <Container keepSize noWrap center gap compact>
              {editing && (
                <AdministrationUserFormDeleteButton
                  disabled={waitingForInfo}
                  userId={userFormInfoPart.initialState.userId}
                  enabled={userFormInfoPart.initialState.enabled}
                  disableUser={userFormInfoPart.disableUser}
                />
              )}
              <Button type="button" disabled={!!state.savingPromise} variant="secondary" onClick={onClose}>
                {translate('ui_processing_cancel')}
              </Button>
              <Button type="button" disabled={waitingForInfo || state.isDisabled} onClick={() => form.submit()}>
                {translate(!editing ? 'ui_processing_create' : 'ui_processing_save')}
              </Button>
            </Container>
          </Container>
          <Container vertical>
            <Loader loading={waitingForInfo && !loadError} state={loadError ? getLoaderState(userFormInfoPart) : undefined} fallback={detailsLoading}>
              <TabPanelList getLoadingSlot={getTabLoadingSlot} />
            </Loader>
          </Container>
        </Container>
      </TabsState>
    </Form>
  );
});
