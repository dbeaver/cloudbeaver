/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { SubjectCreationPanel } from '../../SubjectCreationPanel.js';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { OptionsPanelService } from '@cloudbeaver/core-ui';

import { TeamsAdministrationFormService } from '../TeamsForm/TeamsAdministrationFormService.js';
import { TeamsAdministrationFormState } from '../TeamsForm/TeamsAdministrationFormState.js';

const CreateTeam = importLazyComponent(() => import('./CreateTeam.js').then(m => m.CreateTeam));
const panelGetter = () => CreateTeam;

@injectable(() => [TeamsAdministrationFormService, OptionsPanelService, CommonDialogService])
export class CreateTeamService extends SubjectCreationPanel<TeamsAdministrationFormState> {
  constructor(
    teamsAdministrationFormService: TeamsAdministrationFormService,
    optionsPanelService: OptionsPanelService,
    commonDialogService: CommonDialogService,
  ) {
    super(
      optionsPanelService,
      commonDialogService,
      teamsAdministrationFormService.effects,
      panelGetter,
      () => new TeamsAdministrationFormState(teamsAdministrationFormService, { teamId: null }),
    );
  }
}
