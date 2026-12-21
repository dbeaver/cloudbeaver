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
import { GrantedUsersFormPart } from './GrantedUsersFormPart.js';

const DATA_CONTEXT_TEAM_FORM_GRANTED_USERS_PART = createDataContext<GrantedUsersFormPart>('Team Form Granted Users Part');

export function getGrantedUsersFormPart(formState: IFormState<ITeamFormState>): GrantedUsersFormPart {
  return formState.getPart(DATA_CONTEXT_TEAM_FORM_GRANTED_USERS_PART, () => {
    const { users: usersResource, teams: teamsResource, assignments: teamRoleAssignments } = (formState as TeamsAdministrationFormState).commands;

    return new GrantedUsersFormPart(formState, teamsResource, usersResource, teamRoleAssignments);
  });
}
