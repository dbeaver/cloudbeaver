/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { AuthenticationAdministrationBootstrap } from './AuthenticationAdministrationBootstrap.js';
import { UsersTableOptionsPanelService } from './Administration/Users/UsersTable/UsersTableOptionsPanelService.js';
import { CreateUserService } from './Administration/Users/UsersTable/CreateUserService.js';
import { AdministrationUsersManagementService } from './AdministrationUsersManagementService.js';
import { CreateUserActionService } from './Administration/Users/UsersTable/CreateUserActionService.js';
import { UsersAdministrationService } from './Administration/Users/UsersAdministrationService.js';
import { UsersAdministrationNavigationService } from './Administration/Users/UsersAdministrationNavigationService.js';
import { UserFormOriginPartService } from './Administration/Users/UserForm/Origin/UserFormOriginPartService.js';
import { UserFormInfoPartService } from './Administration/Users/UserForm/Info/UserFormInfoPartService.js';
import { UserFormInfoPartRegistrationService } from './Administration/Users/UserForm/Info/UserFormInfoPartRegistrationService.js';
import { UserFormConnectionAccessPartService } from './Administration/Users/UserForm/ConnectionAccess/UserFormConnectionAccessPartService.js';
import { TeamsTableOptionsPanelService } from './Administration/Users/Teams/TeamsTable/TeamsTableOptionsPanelService.js';
import { AdministrationUserFormService } from './Administration/Users/UserForm/AdministrationUserFormService.js';
import { CreateTeamService } from './Administration/Users/Teams/TeamsTable/CreateTeamService.js';
import { TeamsAdministrationFormService } from './Administration/Users/Teams/TeamsForm/TeamsAdministrationFormService.js';
import { TeamOptionsTabService } from './Administration/Users/Teams/TeamsForm/Options/TeamOptionsTabService.js';
import { GrantedUsersTabService } from './Administration/Users/Teams/TeamsForm/GrantedUsers/GrantedUsersTabService.js';
import { GrantedConnectionsTabService } from './Administration/Users/Teams/TeamsForm/GrantedConnections/GrantedConnectionsTabService.js';
import { TeamsAdministrationNavService } from './Administration/Users/Teams/TeamsAdministrationNavService.js';
import { TeamsAdministrationService } from './Administration/Users/Teams/TeamsAdministrationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication-administration',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, AuthenticationAdministrationBootstrap)
      .addSingleton(CreateUserActionService)
      .addSingleton(UserFormOriginPartService)
      .addSingleton(UserFormInfoPartRegistrationService)
      .addSingleton(UserFormConnectionAccessPartService)
      .addSingleton(TeamOptionsTabService)
      .addSingleton(GrantedUsersTabService)
      .addSingleton(GrantedConnectionsTabService)
      .addSingleton(TeamsAdministrationService)
      .addSingleton(UsersTableOptionsPanelService)
      .addSingleton(CreateUserService)
      .addSingleton(AdministrationUsersManagementService)
      .addSingleton(UsersAdministrationService)
      .addSingleton(UsersAdministrationNavigationService)
      .addSingleton(UserFormInfoPartService)
      .addSingleton(TeamsTableOptionsPanelService)
      .addSingleton(AdministrationUserFormService)
      .addSingleton(CreateTeamService)
      .addSingleton(TeamsAdministrationFormService)
      .addSingleton(TeamsAdministrationNavService);
  },
});
