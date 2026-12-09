/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationWindows } from '@cloudbeaver/core-routing';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';

import { UsersCatalog, UsersResource } from './UsersResource.js';
import { UsersGrantedTeams, UsersGrantedTeamsResource } from './UsersGrantedTeamsResource.js';
import { UsersOriginDetails, UsersOriginDetailsResource } from './UsersOriginDetailsResource.js';
import { UsersMetaParameters, UsersMetaParametersResource } from './UsersMetaParametersResource.js';
import { ActiveUser, UserInfoResource } from './UserInfoResource.js';
import { UserMetaParametersData, UserMetaParametersResource } from './UserMetaParametersResource.js';
import { UserInfoMetaParametersData, UserInfoMetaParametersResource } from './UserInfoMetaParametersResource.js';
import { UserDataRegistry, UserDataService } from './UserDataService.js';
import { UserConfigurationLifecycle, UserConfigurationService } from './UserConfiguration/UserConfigurationService.js';
import { LocalUserDataStorage, LocalUserStorage } from './LocalUserDataStorage.js';
import { UserConfigurationPersistence, UserConfigurationStorage } from './UserConfiguration/UserConfigurationStorage.js';
import { UserConfigurationData, UserConfigurationResource } from './UserConfiguration/UserConfigurationResource.js';
import { UserConfigurationStartup } from './UserConfigurationBootstrap.js';
import { TeamsCatalog, TeamsResource } from './TeamsResource.js';
import { TeamsManagement, TeamsManagerService } from './TeamsManagerService.js';
import { TeamRoleCatalog, TeamRolesResource } from './TeamRolesResource.js';
import { TeamInfoMetaParameters, TeamInfoMetaParametersResource } from './TeamInfoMetaParametersResource.js';
import { TeamMetaParametersData, TeamMetaParametersResource } from './TeamMetaParametersResource.js';
import { AuthenticationLocale } from './LocaleService.js';
import { PasswordPolicyService, PasswordPolicyValidation } from './PasswordPolicyService.js';
import { AuthRoleCatalog, AuthRolesResource } from './AuthRolesResource.js';
import { AuthPreferences, AuthSettingsService } from './AuthSettingsService.js';
import { AuthProviderCatalog, AuthProvidersResource } from './AuthProvidersResource.js';
import { AuthProviderRegistry, AuthProviderService } from './AuthProviderService.js';
import { AuthInfo, AuthInfoService } from './AuthInfoService.js';
import { AuthConfigurationCatalog, AuthConfigurationsResource } from './AuthConfigurationsResource.js';
import { AuthConfigurationParameters, AuthConfigurationParametersResource } from './AuthConfigurationParametersResource.js';
import { AppAuthentication, AppAuthService } from './AppAuthService.js';

export const authenticationLayer = AppAuthentication.layer.pipe(
  Layer.provideMerge(ActiveUser.layer),
  Layer.provideMerge(AuthProviderRegistry.layer),
  Layer.provideMerge(AuthProviderCatalog.layer),
  Layer.provideMerge(AuthConfigurationCatalog.layer),
  Layer.provide(coreRootLayer),
);

export const userDataLayer = UserDataRegistry.layer.pipe(
  Layer.provideMerge(LocalUserStorage.layer),
  Layer.provide(Layer.merge(authenticationLayer, appStorageLayer)),
);

const authInfoLayer = AuthInfo.layer.pipe(Layer.provide(Layer.mergeAll(authenticationLayer, coreRootLayer, ApplicationWindows.layer)));

export const usersCatalogLayer = UsersCatalog.layer.pipe(
  Layer.provideMerge(authInfoLayer),
  Layer.provide(Layer.merge(authenticationLayer, coreRootLayer)),
);

const usersDetailsLayer = Layer.mergeAll(UsersGrantedTeams.layer, UsersOriginDetails.layer, UsersMetaParameters.layer).pipe(
  Layer.provideMerge(usersCatalogLayer),
  Layer.provide(GraphQLTransport.layer),
);

export const userConfigurationPersistenceLayer = UserConfigurationPersistence.layer.pipe(
  Layer.provideMerge(UserConfigurationData.layer),
  Layer.provide(Layer.mergeAll(authenticationLayer, coreRootLayer, userDataLayer)),
);

const activeUserDetailsLayer = UserConfigurationStartup.layer.pipe(
  Layer.provideMerge(UserConfigurationLifecycle.layer),
  Layer.provideMerge(userConfigurationPersistenceLayer),
  Layer.provideMerge(Layer.merge(UserMetaParametersData.layer, UserInfoMetaParametersData.layer)),
  Layer.provide(Layer.mergeAll(authenticationLayer, coreRootLayer, userDataLayer)),
);

export const teamsLayer = Layer.mergeAll(TeamsManagement.layer, TeamInfoMetaParameters.layer, TeamRoleCatalog.layer, TeamMetaParametersData.layer).pipe(
  Layer.provideMerge(TeamsCatalog.layer),
  Layer.provide(coreRootLayer),
);

const authPolicyLayer = Layer.mergeAll(AuthRoleCatalog.layer, PasswordPolicyValidation.layer, AuthConfigurationParameters.layer).pipe(
  Layer.provide(Layer.merge(coreRootLayer, Localization.layer)),
);

const authSettingsLayer = AuthPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-authentication',
  effectLayer: Layer.mergeAll(
    authenticationLayer,
    userDataLayer,
    usersDetailsLayer,
    activeUserDetailsLayer,
    teamsLayer,
    authPolicyLayer,
    authSettingsLayer,
    AuthenticationLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AuthenticationLocale), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserConfigurationStartup)), App))
      .addSingleton(Dependency, proxy(AppAuthService))
      .addSingleton(Dependency, proxy(UsersResource))
      .addSingleton(Dependency, proxy(UsersGrantedTeamsResource))
      .addSingleton(Dependency, proxy(UsersOriginDetailsResource))
      .addSingleton(Dependency, proxy(UsersMetaParametersResource))
      .addSingleton(Dependency, proxy(UserInfoResource))
      .addSingleton(Dependency, proxy(UserConfigurationResource))
      .addSingleton(Dependency, proxy(UserMetaParametersResource))
      .addSingleton(Dependency, proxy(UserInfoMetaParametersResource))
      .addSingleton(Dependency, proxy(TeamsResource))
      .addSingleton(Dependency, proxy(TeamRolesResource))
      .addSingleton(Dependency, proxy(TeamInfoMetaParametersResource))
      .addSingleton(Dependency, proxy(TeamMetaParametersResource))
      .addSingleton(Dependency, proxy(AuthRolesResource))
      .addSingleton(Dependency, proxy(AuthProvidersResource))
      .addSingleton(Dependency, proxy(AuthConfigurationsResource))
      .addSingleton(Dependency, proxy(AuthConfigurationParametersResource))
      .addSingleton(AppAuthService, factory(app => app.getEffectService(AppAuthentication), App))
      .addSingleton(UsersResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UsersCatalog).resource), App))
      .addSingleton(
        UsersGrantedTeamsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UsersGrantedTeams).resource), App),
      )
      .addSingleton(
        UsersOriginDetailsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UsersOriginDetails).resource), App),
      )
      .addSingleton(
        UsersMetaParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UsersMetaParameters).resource), App),
      )
      .addSingleton(UserInfoResource, factory(app => app.getEffectService(ActiveUser), App))
      .addSingleton(
        UserConfigurationResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserConfigurationData).resource), App),
      )
      .addSingleton(
        UserMetaParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserMetaParametersData).resource), App),
      )
      .addSingleton(
        UserInfoMetaParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserInfoMetaParametersData).resource), App),
      )
      .addSingleton(UserDataService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserDataRegistry).service), App))
      .addSingleton(
        UserConfigurationService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserConfigurationLifecycle)), App),
      )
      .addSingleton(LocalUserDataStorage, factory(app => app.getEffectRuntime().runSync(app.getEffectService(LocalUserStorage).service), App))
      .addSingleton(
        UserConfigurationStorage,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserConfigurationPersistence).storage), App),
      )
      .addSingleton(TeamsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TeamsCatalog).resource), App))
      .addSingleton(TeamsManagerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TeamsManagement).service), App))
      .addSingleton(TeamRolesResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TeamRoleCatalog).resource), App))
      .addSingleton(
        TeamInfoMetaParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(TeamInfoMetaParameters).resource), App),
      )
      .addSingleton(
        TeamMetaParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(TeamMetaParametersData).resource), App),
      )
      .addSingleton(PasswordPolicyService, factory(app => app.getEffectService(PasswordPolicyValidation), App))
      .addSingleton(AuthRolesResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthRoleCatalog).resource), App))
      .addSingleton(AuthSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthPreferences).service), App))
      .addSingleton(AuthProvidersResource, factory(app => app.getEffectService(AuthProviderCatalog), App))
      .addSingleton(AuthProviderService, factory(app => app.getEffectService(AuthProviderRegistry), App))
      .addSingleton(AuthInfoService, factory(app => app.getEffectService(AuthInfo), App))
      .addSingleton(AuthConfigurationsResource, factory(app => app.getEffectService(AuthConfigurationCatalog), App))
      .addSingleton(
        AuthConfigurationParametersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthConfigurationParameters).resource), App),
      );
  },
});
