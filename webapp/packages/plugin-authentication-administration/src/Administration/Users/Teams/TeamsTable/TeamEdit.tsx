/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationFormLoading } from '@cloudbeaver/core-administration/loading';
import { observer } from 'mobx-react-lite';

import { TeamsResource } from '@cloudbeaver/core-authentication';
import { ColoredContainer, ConfirmationDialog, GroupBack, GroupTitle, Text, useExecutor, useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { FormMode } from '@cloudbeaver/core-ui';

import { TeamFormSkeleton } from '../TeamsForm/TeamFormSkeleton.js';
import { TeamForm } from '../TeamsForm/TeamForm.js';
import { useTeamsAdministrationFormState } from '../TeamsForm/useTeamsAdministrationFormState.js';
import { TeamsTableOptionsPanelService } from './TeamsTableOptionsPanelService.js';

interface Props {
  item: string;
  onClose: () => void;
}

export const TeamEdit = observer<Props>(function TeamEdit({ item }) {
  const translate = useTranslate();
  const teamsTableOptionsPanelService = useService(TeamsTableOptionsPanelService);
  const commonDialogService = useService(CommonDialogService);
  const team = useResource(TeamEdit, TeamsResource, item);

  const formState = useTeamsAdministrationFormState(item, state => state.setMode(FormMode.Edit))!;

  useExecutor({
    executor: teamsTableOptionsPanelService.onClose,
    handlers: [
      async function closeHandler(event, contexts) {
        if (formState.isChanged && event === 'before') {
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
    <ColoredContainer aria-label={translate('plugin_authentication_administration_team_form_edit_label')} parent vertical noWrap surface gap compact>
      <GroupTitle header keepSize>
        <GroupBack onClick={teamsTableOptionsPanelService.close}>
          <Text truncate>
            {translate('ui_edit')}
            {team.data?.teamName ? ` "${team.data.teamName}"` : ''}
          </Text>
        </GroupBack>
      </GroupTitle>
      <AdministrationFormLoading fallback={<TeamFormSkeleton />}>
        <TeamForm state={formState} onCancel={teamsTableOptionsPanelService.close} />
      </AdministrationFormLoading>
    </ColoredContainer>
  );
});
