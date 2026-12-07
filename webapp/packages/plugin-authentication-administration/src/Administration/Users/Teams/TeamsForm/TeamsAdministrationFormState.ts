/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { FormState } from '@cloudbeaver/core-ui';

import type { ITeamFormState, TeamsAdministrationFormService } from './TeamsAdministrationFormService.js';

export class TeamsAdministrationFormState extends FormState<ITeamFormState> {
  private retiring = false;

  get isDisposed(): boolean {
    return this.retiring;
  }

  constructor(serviceProvider: IServiceProvider, teamsAdministrationFormService: TeamsAdministrationFormService, config: ITeamFormState) {
    super(serviceProvider, teamsAdministrationFormService, config);
  }

  override dispose(): Promise<void> {
    this.retiring = true;
    return super.dispose();
  }
}
