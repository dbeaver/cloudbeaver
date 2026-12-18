/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerConfigurationAdministrationNavService, ServerConfigurationFormService } from '@cloudbeaver/plugin-administration';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';

import { TeamsAdministrationService } from './Administration/Users/Teams/TeamsAdministrationService.js';
import { CreateUserActionService } from './Administration/Users/UsersTable/CreateUserActionService.js';
import { UserFormOriginPartService } from './Administration/Users/UserForm/Origin/UserFormOriginPartService.js';
import { UserFormInfoPartRegistrationService } from './Administration/Users/UserForm/Info/UserFormInfoPartRegistrationService.js';
import { UserFormConnectionAccessPartService } from './Administration/Users/UserForm/ConnectionAccess/UserFormConnectionAccessPartService.js';
import { UsersAdministrationService } from './Administration/Users/UsersAdministrationService.js';
import { TeamOptionsTabService } from './Administration/Users/Teams/TeamsForm/Options/TeamOptionsTabService.js';
import { GrantedUsersTabService } from './Administration/Users/Teams/TeamsForm/GrantedUsers/GrantedUsersTabService.js';
import { GrantedConnectionsTabService } from './Administration/Users/Teams/TeamsForm/GrantedConnections/GrantedConnectionsTabService.js';

const ServerConfigurationAuthenticationPanel = importLazyComponent(() =>
  import('./Administration/ServerConfiguration/ServerConfigurationAuthenticationPanel.js').then(m => m.ServerConfigurationAuthenticationPanel),
);

@injectable(() => [
  CreateUserActionService,
  UserFormOriginPartService,
  UserFormInfoPartRegistrationService,
  UserFormConnectionAccessPartService,
  UsersAdministrationService,
  TeamOptionsTabService,
  GrantedUsersTabService,
  GrantedConnectionsTabService,
  ServerConfigurationAdministrationNavService,
  AuthenticationService,
  TeamsAdministrationService,
  ServerConfigurationFormService,
])
export class AuthenticationAdministrationBootstrap extends Bootstrap {
  constructor(
    private readonly createUserActionService: CreateUserActionService,
    private readonly userFormOriginPartService: UserFormOriginPartService,
    private readonly userFormInfoPartRegistrationService: UserFormInfoPartRegistrationService,
    private readonly userFormConnectionAccessPartService: UserFormConnectionAccessPartService,
    private readonly usersAdministrationService: UsersAdministrationService,
    private readonly teamOptionsTabService: TeamOptionsTabService,
    private readonly grantedUsersTabService: GrantedUsersTabService,
    private readonly grantedConnectionsTabService: GrantedConnectionsTabService,
    private readonly serverConfigurationAdministrationNavService: ServerConfigurationAdministrationNavService,
    private readonly authenticationService: AuthenticationService,
    private readonly teamsAdministrationService: TeamsAdministrationService,
    private readonly serverConfigurationFormService: ServerConfigurationFormService,
  ) {
    super();
  }

  override register(): void {
    this.serverConfigurationFormService.parts.add({
      key: 'authentication',
      name: 'authentication_administration_server_configuration_authentication',
      order: 2,
      panel: () => ServerConfigurationAuthenticationPanel,
    });

    this.teamsAdministrationService.register();
    this.authenticationService.setConfigureAuthProvider(() => this.serverConfigurationAdministrationNavService.navToSettings());

    this.createUserActionService.register();
    this.userFormOriginPartService.register();
    this.userFormInfoPartRegistrationService.register();
    this.userFormConnectionAccessPartService.register();
    this.usersAdministrationService.register();
    this.teamOptionsTabService.register();
    this.grantedUsersTabService.register();
    this.grantedConnectionsTabService.register();
  }
}
