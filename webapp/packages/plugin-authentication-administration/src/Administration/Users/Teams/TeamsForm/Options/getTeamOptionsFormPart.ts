/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { TeamsAdministrationFormState } from '../TeamsAdministrationFormState.js';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import { TeamOptionsFormPart } from './TeamOptionsFormPart.js';

const DATA_CONTEXT_TEAM_FORM_OPTIONS_PART = createDataContext<TeamOptionsFormPart>('Team Form Options Part');

export function getTeamOptionsFormPart(formState: IFormState<ITeamFormState>): TeamOptionsFormPart {
  return formState.getPart(DATA_CONTEXT_TEAM_FORM_OPTIONS_PART, () => {
    const { teams: teamsResource, teamMetadata: metadata } = (formState as TeamsAdministrationFormState).commands;
    const inputs = (formState as TeamsAdministrationFormState).teamsAdministrationFormService;
    const localizationService = inputs.localization;

    return new TeamOptionsFormPart(formState, teamsResource, metadata, localizationService);
  });
}
