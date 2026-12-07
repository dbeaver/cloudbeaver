/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AUTH_PROVIDER_LOCAL_ID, PublicAuthProviderAccess } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { AdministrationUsersManagementService } from '../../../AdministrationUsersManagementService.js';
import { UsersAdministrationService } from '../UsersAdministrationService.js';

const CreateUserButton = importLazyComponent(() => import('./CreateUserButton.js').then(m => m.CreateUserButton));

@injectable(() => [PublicAuthProviderAccess, UsersAdministrationService, AdministrationUsersManagementService])
export class CreateUserBootstrap extends Bootstrap {
  constructor(
    private readonly authProviders: PublicAuthProviderAccess,
    private readonly usersAdministrationService: UsersAdministrationService,
    private readonly administrationUsersManagementService: AdministrationUsersManagementService,
  ) {
    super();
  }

  override register(): void {
    this.usersAdministrationService.actions.add(
      CreateUserButton,
      2,
      () =>
        this.administrationUsersManagementService.externalUserProviderEnabled ||
        !this.authProviders.snapshot.rows.some(provider => provider.id === AUTH_PROVIDER_LOCAL_ID),
      () => [this.authProviders.loader(), ...this.administrationUsersManagementService.loaders],
    );
  }
}
