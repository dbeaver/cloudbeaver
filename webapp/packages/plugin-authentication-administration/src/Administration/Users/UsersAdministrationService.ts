/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { authenticationAdministration } from '@cloudbeaver/core-authentication/Effect/composition/AuthenticationAdministration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import React from 'react';

import { AdministrationItemService, type IAdministrationItem } from '@cloudbeaver/core-administration';
import { type AdminUser } from '@cloudbeaver/core-authentication';
import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { TabsContainer } from '@cloudbeaver/core-ui';

import { EUsersAdministrationSub, UsersAdministrationNavigationService } from './UsersAdministrationNavigationService.js';
import type { IUserFilters } from './UsersTable/Filters/useUsersTableFilters.js';

const UserCredentialsList = React.lazy(async () => {
  const { UserCredentialsList } = await import('./UsersTable/UserCredentialsList.js');
  return { default: UserCredentialsList };
});

const UsersDrawerItem = React.lazy(async () => {
  const { UsersDrawerItem } = await import('./UsersDrawerItem.js');
  return { default: UsersDrawerItem };
});

const UsersAdministration = React.lazy(async () => {
  const { UsersAdministration } = await import('./UsersAdministration.js');
  return { default: UsersAdministration };
});

export interface IUserDetailsInfoProps {
  user: AdminUser;
}

export interface IUsersActionButtonProps {
  filters: IUserFilters;
}

@injectable(() => [AdministrationItemService, EffectCompatibilityBootstrap])
export class UsersAdministrationService extends Bootstrap {
  readonly tabsContainer: TabsContainer;
  readonly userDetailsInfoPlaceholder: PlaceholderContainer<IUserDetailsInfoProps>;
  readonly informationPlaceholder: PlaceholderContainer;
  readonly actions = new PlaceholderContainer();
  readonly actionButtonsPlaceholder: PlaceholderContainer<IUsersActionButtonProps>;
  administrationItem!: IAdministrationItem;

  constructor(
    private readonly administrationItemService: AdministrationItemService,
    private readonly runtime: EffectCompatibilityBootstrap,
  ) {
    super();
    this.userDetailsInfoPlaceholder = new PlaceholderContainer();
    this.tabsContainer = new TabsContainer('Access Control');
    this.informationPlaceholder = new PlaceholderContainer();
    this.actionButtonsPlaceholder = new PlaceholderContainer();
  }

  override register(): void {
    this.administrationItem = this.administrationItemService.create({
      name: UsersAdministrationNavigationService.ItemName,
      order: 4,
      sub: [
        {
          name: EUsersAdministrationSub.MetaProperties,
        },
        {
          name: EUsersAdministrationSub.Users,
          onDeActivate: this.handleUsersDeactivate.bind(this),
        },
        {
          name: EUsersAdministrationSub.Teams,
          onDeActivate: this.handleTeamsDeactivate.bind(this),
        },
      ],
      defaultSub: EUsersAdministrationSub.Users,
      getContentComponent: () => UsersAdministration,
      getDrawerComponent: () => UsersDrawerItem,
    });

    this.userDetailsInfoPlaceholder.add(UserCredentialsList, 0);
  }

  private handleUsersDeactivate(param: string | null, configurationWizard: boolean, outside: boolean) {
    if (outside) {
    }
  }

  private handleTeamsDeactivate(param: string | null, configurationWizard: boolean, outside: boolean) {
    if (outside) {
      const session = this.runtime.applicationIfInitialized?.current;

      if (session?.active) {
        authenticationAdministration(session).teams.cleanNewFlags();
      }
    }
  }
}
