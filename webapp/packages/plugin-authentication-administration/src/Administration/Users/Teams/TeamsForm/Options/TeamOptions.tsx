/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  useAuthenticationAdministration,
  Button,
  Container,
  Group,
  InputField,
  Textarea,
  useAutoLoad,
  useFormCustomInputValidation,
  useServerConfig,
  useTranslate,
} from '@cloudbeaver/core-blocks';

import { useAtomValue } from '@effect/atom-react';
import { observer } from 'mobx-react-lite';

import { type TabContainerPanelComponent, useTab, useTabState } from '@cloudbeaver/core-ui';

import type { TeamFormProps } from '../TeamsAdministrationFormService.js';
import { Permissions } from './Permissions.js';
import { TeamMetaParameters } from './TeamMetaParameters.js';
import type { TeamOptionsFormPart } from './TeamOptionsFormPart.js';
import { ENTITY_ID_VALIDATION } from '../../../shared/ENTITY_ID_VALIDATION.js';

export const TeamOptions: TabContainerPanelComponent<TeamFormProps> = observer(function TeamOptions({ formState, tabId }) {
  const serverConfigResource = useServerConfig();
  const tabState = useTabState<TeamOptionsFormPart>();
  const translate = useTranslate();
  const edit = formState.mode === 'edit';
  useAtomValue(useAuthenticationAdministration().teamMetadata.changes);
  const tab = useTab(tabId);
  const loaded = tabState.isLoaded();
  const disabled = formState.isDisabled || !loaded;
  const canRetry = tabState.isError() && (!loaded || tabState.isOutdated());

  useAutoLoad(TeamOptions, tabState, tab.selected);

  const { ref: idValidationRef } = useFormCustomInputValidation<string>(value => {
    const v = value.trim();

    if (!v) {
      return translate('ui_field_is_required');
    }

    if (!v.match(ENTITY_ID_VALIDATION)) {
      return translate('plugin_authentication_administration_team_id_validation_error');
    }

    return null;
  });

  return (
    <Container overflow>
      <Group small gap>
        <InputField ref={idValidationRef} name="teamId" state={tabState.state} readOnly={edit || disabled} required small fill>
          {translate('administration_teams_team_id')}
        </InputField>
        <InputField name="teamName" state={tabState.state} readOnly={disabled} required small fill>
          {translate('administration_teams_team_name')}
        </InputField>
        <Textarea name="description" state={tabState.state} readOnly={disabled} small fill>
          {translate('administration_teams_team_description')}
        </Textarea>
      </Group>
      {!serverConfigResource.data?.distributed && <Permissions state={tabState.state} disabled={disabled} />}
      <TeamMetaParameters state={tabState.state} disabled={disabled} />
      {canRetry && (
        <Button type="button" variant="secondary" disabled={formState.isDisabled} onClick={() => tabState.reload()}>
          {translate('ui_processing_retry')}
        </Button>
      )}
    </Container>
  );
});
