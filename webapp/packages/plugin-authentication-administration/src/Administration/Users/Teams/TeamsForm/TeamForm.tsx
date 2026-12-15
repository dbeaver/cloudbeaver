/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { AdministrationFormLoading, AdministrationFormSkeleton } from '@cloudbeaver/core-administration';

import { Alert, Button, Container, Form, s, StatusMessage, useForm, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ENotificationType, NotificationService } from '@cloudbeaver/core-events';
import { EAdminPermission, ServerConfigResource } from '@cloudbeaver/core-root';
import { FormMode, TabList, TabPanelList, TabsState } from '@cloudbeaver/core-ui';
import { getFirstException } from '@cloudbeaver/core-utils';
import { GrantManagementTableSkeleton } from '@cloudbeaver/plugin-data-grid';

import { ConnectionAccessPlaceholder } from '../../shared/ConnectionAccessPlaceholder.js';
import { getTeamOptionsFormPart } from './Options/getTeamOptionsFormPart.js';
import style from './TeamForm.module.css';
import { TeamsAdministrationFormService } from './TeamsAdministrationFormService.js';
import type { TeamsAdministrationFormState } from './TeamsAdministrationFormState.js';

const loadingSlots: Record<string, ReactNode> = {
  options: <AdministrationFormSkeleton />,
  'granted-users': <GrantManagementTableSkeleton />,
};

interface Props {
  state: TeamsAdministrationFormState;
  onCancel?: () => void;
  className?: string;
}

export const TeamForm = observer<Props>(function TeamForm({ state, onCancel }) {
  const styles = useS(style);
  const teamsAdministrationFormService = useService(TeamsAdministrationFormService);
  const serverConfigResource = useService(ServerConfigResource);
  const notificationService = useService(NotificationService);
  const translate = useTranslate();
  const editing = state.mode === 'edit';
  const form = useForm({
    onSubmit: async function onSubmit() {
      const initialMode = state.mode;
      const title = state.mode === 'create' ? 'administration_teams_team_info_created' : 'administration_teams_team_info_updated';

      const saved = await state.save();
      const exception = getFirstException(state.exception);

      if (saved) {
        const message = state.state.teamId ?? '';

        notificationService.logSuccess({ title, message });

        if (initialMode === FormMode.Create) {
          onCancel?.();
        }
      } else {
        if (exception) {
          const errorKey = state.mode === 'create' ? 'administration_teams_team_create_error' : 'administration_teams_team_save_error';
          notificationService.logException(exception, errorKey);
        }

        // team created but other parts failed
        if (initialMode === 'create' && state.mode === 'edit') {
          notificationService.logSuccess({ title: 'administration_teams_team_info_created', message: state.state?.teamId ?? '' });
        }
      }
    },
  });

  function getTabLoadingSlot(tabId: string) {
    const teamId = state.state.teamId;

    if (tabId === 'granted-users' && teamId && teamId === serverConfigResource.data?.defaultUserTeam) {
      return <Alert className="tw:h-max">{translate('plugin_authentication_administration_team_default_users_tooltip')}</Alert>;
    }

    if (tabId === 'granted-connections') {
      return <ConnectionAccessPlaceholder fullAccess={getTeamOptionsFormPart(state).state.teamPermissions.includes(EAdminPermission.admin)} />;
    }

    return loadingSlots[tabId] ?? loadingSlots['options'];
  }

  return (
    <Form context={form} contents>
      <TabsState container={teamsAdministrationFormService.parts} formState={state}>
        <Container noWrap vertical>
          <Container className={s(styles, { topBar: true })} gap keepSize>
            <Container className={s(styles, { tabArea: true })} fill>
              <StatusMessage exception={getFirstException(state.exception)} message={state.statusMessage} type={ENotificationType.Info} />
              <TabList className={s(styles, { tabs: true })} disabled={false} underline big />
            </Container>
            <Container className={s(styles, { actions: true })} keepSize noWrap center gap compact>
              <Button type="button" disabled={state.isDisabled} variant="secondary" onClick={onCancel}>
                {translate('ui_processing_cancel')}
              </Button>
              <Button type="button" loading={state.isSaving} disabled={state.isDisabled || !state.isChanged} onClick={() => form.submit()}>
                {translate(!editing ? 'ui_processing_create' : 'ui_processing_save')}
              </Button>
            </Container>
          </Container>
          <Container className={s(styles, { panels: true })} vertical noWrap>
            <AdministrationFormLoading fallback={loadingSlots['options']}>
              <TabPanelList getLoadingSlot={getTabLoadingSlot} />
            </AdministrationFormLoading>
          </Container>
        </Container>
      </TabsState>
    </Form>
  );
});
