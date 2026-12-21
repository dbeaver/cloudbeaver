/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { authenticationAdministration } from '@cloudbeaver/core-authentication/Effect/composition/AuthenticationAdministration.js';
import type { AdministrationCommands } from '@cloudbeaver/core-authentication/Effect/composition/AuthenticationAdministration.js';
import { FormState } from '@cloudbeaver/core-ui';

import type { ITeamFormState, TeamsAdministrationFormService } from './TeamsAdministrationFormService.js';

export class TeamsAdministrationFormState extends FormState<ITeamFormState> {
  readonly session;
  readonly commands: AdministrationCommands;
  private retiring = false;

  get isDisposed(): boolean {
    return this.retiring;
  }

  constructor(
    readonly teamsAdministrationFormService: TeamsAdministrationFormService,
    config: ITeamFormState,
  ) {
    super(teamsAdministrationFormService, config);
    const session = teamsAdministrationFormService.effects.application.current;

    if (!session?.active) {
      throw new Error('Administration draft requires an active session');
    }

    this.session = session;
    this.commands = authenticationAdministration(session);
  }

  override dispose(): Promise<void> {
    this.retiring = true;
    return super.dispose();
  }
}
