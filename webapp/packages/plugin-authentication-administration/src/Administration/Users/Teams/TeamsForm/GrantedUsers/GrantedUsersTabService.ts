/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';

import { importLazyComponent } from '@cloudbeaver/core-blocks';

import { TeamsAdministrationFormService } from '../TeamsAdministrationFormService.js';
import { getGrantedUsersFormPart } from './getGrantedUsersFormPart.js';

const GrantedUsersTable = importLazyComponent(() => import('./GrantedUsersTable.js').then(m => m.GrantedUsersTable));

@injectable(() => [TeamsAdministrationFormService])
export class GrantedUsersTabService {
  private readonly key: string;

  constructor(private readonly teamsAdministrationFormService: TeamsAdministrationFormService) {
    this.key = 'granted-users';
  }

  register(): void {
    this.teamsAdministrationFormService.parts.add({
      key: this.key,
      name: 'administration_teams_team_granted_users_tab_title',
      title: 'administration_teams_team_granted_users_tab_title',
      order: 2,
      stateGetter: props => () => getGrantedUsersFormPart(props.formState),
      panel: () => GrantedUsersTable,
    });
  }
}
