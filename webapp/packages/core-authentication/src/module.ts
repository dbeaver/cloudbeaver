/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { UsersResource } from './UsersResource.js';
import { UsersMetaParametersResource } from './UsersMetaParametersResource.js';
import { AdminUserMetadataAccess } from './Effect/compatibility/AdminUserMetadataAccess.js';
import { UserInfoResource } from './UserInfoResource.js';
import { ActiveUserCompatibilityBootstrap } from './Effect/compatibility/ActiveUserCompatibilityBootstrap.js';
import { SubjectInventoryBootstrap } from './Effect/compatibility/SubjectInventoryBootstrap.js';
import { UserMetaParametersResource } from './UserMetaParametersResource.js';
import { UserDataService } from './UserDataService.js';
import { UserConfigurationService } from './UserConfiguration/UserConfigurationService.js';
import { LocalUserDataStorage } from './LocalUserDataStorage.js';
import { UserConfigurationStorage } from './UserConfiguration/UserConfigurationStorage.js';
import { UserConfigurationAccess } from './Effect/compatibility/UserConfigurationAccess.js';
import { UserConfigurationBootstrap } from './UserConfigurationBootstrap.js';
import { TeamsResource } from './TeamsResource.js';
import { TeamsManagerService } from './TeamsManagerService.js';
import { TeamRoleAssignments } from './TeamRoleAssignments.js';
import { AdminTeamMetaParametersAccess } from './Effect/compatibility/AdminTeamMetaParametersAccess.js';
import { LocaleService } from './LocaleService.js';
import { PasswordPolicyService } from './PasswordPolicyService.js';
import { AuthRolesResource } from './AuthRolesResource.js';
import { AuthSettingsService } from './AuthSettingsService.js';
import { PublicAuthProviderAccess } from './Effect/compatibility/PublicAuthProviderAccess.js';
import { AuthProviderService } from './AuthProviderService.js';
import { AuthInfoService } from './AuthInfoService.js';
import { AppAuthService } from './AppAuthService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-authentication',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection
        .addSingleton(LocaleService)
        .addSingleton(ActiveUserCompatibilityBootstrap)
        .addSingleton(SubjectInventoryBootstrap)
        .addSingleton(UserConfigurationBootstrap);

      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ActiveUserCompatibilityBootstrap));
      registerBootstrapSlot(provider => provider.getService(SubjectInventoryBootstrap));
      registerBootstrapSlot(provider => provider.getService(UserConfigurationBootstrap));
      registerBootstrapSlot(provider => provider.getService(PublicAuthProviderAccess));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, ActiveUserCompatibilityBootstrap)
        .addSingleton(Bootstrap, SubjectInventoryBootstrap)
        .addSingleton(Bootstrap, UserConfigurationBootstrap)
        .addSingleton(Bootstrap, proxy(PublicAuthProviderAccess));
    }

    serviceCollection
      .addSingleton(AppAuthService, provider => {
        const service = new AppAuthService(provider.getService(ServerConfigResource), provider.getService(UserInfoResource));
        service.register();

        return service;
      })
      .addSingleton(UsersResource)
      .addSingleton(UsersMetaParametersResource)
      .addSingleton(AdminUserMetadataAccess)
      .addSingleton(UserInfoResource)
      .addSingleton(UserConfigurationAccess)
      .addSingleton(UserMetaParametersResource)
      .addSingleton(UserDataService)
      .addSingleton(UserConfigurationService)
      .addSingleton(LocalUserDataStorage)
      .addSingleton(UserConfigurationStorage)
      .addSingleton(TeamsResource)
      .addSingleton(TeamsManagerService)
      .addSingleton(TeamRoleAssignments)
      .addSingleton(AdminTeamMetaParametersAccess)
      .addSingleton(PasswordPolicyService)
      .addSingleton(AuthRolesResource)
      .addSingleton(AuthSettingsService)
      .addSingleton(PublicAuthProviderAccess)
      .addSingleton(AuthProviderService)
      .addSingleton(AuthInfoService);
  },
});
