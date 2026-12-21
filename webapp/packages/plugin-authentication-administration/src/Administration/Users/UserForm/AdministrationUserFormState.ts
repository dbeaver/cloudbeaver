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

import type { AdministrationUserFormService, IUserFormState } from './AdministrationUserFormService.js';

export class AdministrationUserFormState extends FormState<IUserFormState> {
  readonly session;
  readonly commands: AdministrationCommands;
  private retiring = false;

  get disposed(): boolean {
    return this.retiring;
  }

  constructor(
    readonly administrationUserFormService: AdministrationUserFormService,
    config: IUserFormState,
  ) {
    super(administrationUserFormService, config);
    const session = administrationUserFormService.effects.application.current;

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
