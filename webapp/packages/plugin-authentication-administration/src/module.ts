/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AdministrationItems, AdministrationScreen } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { AuthProviderCatalog, TeamsCatalog, UsersCatalog } from '@cloudbeaver/core-authentication';
import { authenticationLayer, teamsLayer, usersCatalogLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { AdministrationViews, administrationViewsLayer, ServerConfigurationForms, serverConfigurationFormsLayer } from '@cloudbeaver/plugin-administration/module';
import { AuthenticationInteraction, authenticationInteractionLayer } from '@cloudbeaver/plugin-authentication/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { AuthenticationLocaleService } from './AuthenticationLocaleService.js';
import { UsersTableOptionsPanelService } from './Administration/Users/UsersTable/UsersTableOptionsPanelService.js';
import { CreateUserService } from './Administration/Users/UsersTable/CreateUserService.js';
import { AdministrationUsersManagementService } from './AdministrationUsersManagementService.js';
import { CreateUserBootstrap } from './Administration/Users/UsersTable/CreateUserBootstrap.js';
import { UsersAdministrationService } from './Administration/Users/UsersAdministrationService.js';
import { UserFormBaseBootstrap } from './Administration/Users/UserForm/UserFormBaseBootstrap.js';
import { UsersAdministrationNavigationService } from './Administration/Users/UsersAdministrationNavigationService.js';
import { UserFormOriginPartBootstrap } from './Administration/Users/UserForm/Origin/UserFormOriginPartBootstrap.js';
import { UserFormInfoPartService } from './Administration/Users/UserForm/Info/UserFormInfoPartService.js';
import { UserFormInfoPartBootstrap } from './Administration/Users/UserForm/Info/UserFormInfoPartBootstrap.js';
import { UserFormConnectionAccessPartBootstrap } from './Administration/Users/UserForm/ConnectionAccess/UserFormConnectionAccessPartBootstrap.js';
import { TeamsTableOptionsPanelService } from './Administration/Users/Teams/TeamsTable/TeamsTableOptionsPanelService.js';
import { AdministrationUserFormService } from './Administration/Users/UserForm/AdministrationUserFormService.js';
import { CreateTeamService } from './Administration/Users/Teams/TeamsTable/CreateTeamService.js';
import { TeamsAdministrationFormService } from './Administration/Users/Teams/TeamsForm/TeamsAdministrationFormService.js';
import { TeamOptionsTabService } from './Administration/Users/Teams/TeamsForm/Options/TeamOptionsTabService.js';
import { GrantedUsersTabService } from './Administration/Users/Teams/TeamsForm/GrantedUsers/GrantedUsersTabService.js';
import { GrantedConnectionsTabService } from './Administration/Users/Teams/TeamsForm/GrantedConnections/GrantedConnectionsTabService.js';
import { TeamsAdministrationNavService } from './Administration/Users/Teams/TeamsAdministrationNavService.js';
import { TeamsAdministrationService } from './Administration/Users/Teams/TeamsAdministrationService.js';
import { AdministrationUserFormState } from './Administration/Users/UserForm/AdministrationUserFormState.js';
import { TeamsAdministrationFormState } from './Administration/Users/Teams/TeamsForm/TeamsAdministrationFormState.js';

export class AuthenticationAdministration extends Context.Service<AuthenticationAdministration, {
  readonly plugin: Effect.Effect<PluginBootstrap>;
  readonly createUserBootstrap: Effect.Effect<CreateUserBootstrap>;
  readonly userFormBase: UserFormBaseBootstrap;
  readonly userOrigin: Effect.Effect<UserFormOriginPartBootstrap>;
  readonly userInfo: Effect.Effect<UserFormInfoPartBootstrap>;
  readonly userConnectionAccess: Effect.Effect<UserFormConnectionAccessPartBootstrap>;
  readonly users: Effect.Effect<UsersAdministrationService>;
  readonly teamOptions: Effect.Effect<TeamOptionsTabService>;
  readonly locale: AuthenticationLocaleService;
  readonly grantedUsers: Effect.Effect<GrantedUsersTabService>;
  readonly grantedConnections: Effect.Effect<GrantedConnectionsTabService>;
  readonly teams: TeamsAdministrationService;
  readonly usersPanel: Effect.Effect<UsersTableOptionsPanelService>;
  readonly createUser: Effect.Effect<CreateUserService>;
  readonly usersManagement: AdministrationUsersManagementService;
  readonly usersNavigation: Effect.Effect<UsersAdministrationNavigationService>;
  readonly userInfoPart: UserFormInfoPartService;
  readonly teamsPanel: Effect.Effect<TeamsTableOptionsPanelService>;
  readonly userForm: Effect.Effect<AdministrationUserFormService>;
  readonly createTeam: Effect.Effect<CreateTeamService>;
  readonly teamForm: Effect.Effect<TeamsAdministrationFormService>;
  readonly teamsNavigation: Effect.Effect<TeamsAdministrationNavService>;
}>()('@cloudbeaver/plugin-authentication-administration/AuthenticationAdministration') {
  static readonly layer = Layer.effect(
    AuthenticationAdministration,
    Effect.gen(function* makeAuthenticationAdministration() {
      const localization = yield* Localization;
      const authProviders = yield* AuthProviderCatalog;
      const auth = yield* AuthenticationInteraction;
      const serverForms = yield* ServerConfigurationForms;
      const views = yield* AdministrationViews;
      const items = yield* AdministrationItems;
      const screen = yield* AdministrationScreen;
      const userCatalog = yield* UsersCatalog;
      const teamCatalog = yield* TeamsCatalog;
      const projects = yield* ProjectCatalog;
      const options = yield* AppOptionsPanel;
      const dialogs = yield* CommonDialogs;
      const notifications = yield* Notifications;
      const legacy = yield* LegacyServices;
      const scope = yield* Effect.scope;

      const usersManagement = new AdministrationUsersManagementService();
      const teams = new TeamsAdministrationService();
      const userForm = yield* Effect.cached(Effect.map(notifications.service, service => new AdministrationUserFormService(localization, service)));
      const teamForm = yield* Effect.cached(Effect.map(notifications.service, service => new TeamsAdministrationFormService(localization, service)));
      const usersNavigation = yield* Effect.cached(Effect.map(screen, service => new UsersAdministrationNavigationService(service)));
      const users = yield* Effect.cached(Effect.gen(function* makeUsers() {
        const teams = yield* teamCatalog.resource;
        const users = yield* userCatalog.resource;
        return new UsersAdministrationService(items, teams, users);
      }));

      return AuthenticationAdministration.of({
        plugin: yield* Effect.cached(Effect.gen(function* makePlugin() {
          const navigation = yield* views.navigation;
          const authentication = yield* auth;
          const form = yield* serverForms;
          return new PluginBootstrap(navigation, authentication, teams, form);
        })),
        createUserBootstrap: yield* Effect.cached(Effect.map(users, service => new CreateUserBootstrap(authProviders, service, usersManagement))),
        userFormBase: new UserFormBaseBootstrap(),
        userOrigin: yield* Effect.cached(Effect.map(userForm, form => new UserFormOriginPartBootstrap(form))),
        userInfo: yield* Effect.cached(Effect.map(userForm, form => new UserFormInfoPartBootstrap(form))),
        userConnectionAccess: yield* Effect.cached(Effect.map(userForm, form => new UserFormConnectionAccessPartBootstrap(form, projects))),
        users,
        teamOptions: yield* Effect.cached(Effect.map(teamForm, form => new TeamOptionsTabService(form))),
        locale: new AuthenticationLocaleService(localization),
        grantedUsers: yield* Effect.cached(Effect.map(teamForm, form => new GrantedUsersTabService(form))),
        grantedConnections: yield* Effect.cached(Effect.map(teamForm, form => new GrantedConnectionsTabService(projects, form))),
        teams,
        usersPanel: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeUsersPanel() {
            const panel = yield* options.service;
            const users = yield* userCatalog.resource;
            return new UsersTableOptionsPanelService(panel, users);
          }),
          service => Effect.sync(() => service.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        createUser: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeCreateUser() {
            const form = yield* userForm;
            const panel = yield* options.service;
            return new CreateUserService(() => new AdministrationUserFormState(legacy.getService(IServiceProvider), form, { userId: null }), panel, dialogs);
          }),
          service => Effect.promise(() => service.release()),
        ).pipe(Scope.provide(scope))),
        usersManagement,
        usersNavigation,
        userInfoPart: new UserFormInfoPartService(),
        teamsPanel: yield* Effect.cached(Effect.acquireRelease(
          Effect.map(options.service, panel => new TeamsTableOptionsPanelService(panel)),
          service => Effect.sync(() => service.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        userForm,
        createTeam: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeCreateTeam() {
            const form = yield* teamForm;
            const panel = yield* options.service;
            return new CreateTeamService(() => new TeamsAdministrationFormState(legacy.getService(IServiceProvider), form, { teamId: null }), panel, dialogs);
          }),
          service => Effect.promise(() => service.release()),
        ).pipe(Scope.provide(scope))),
        teamForm,
        teamsNavigation: yield* Effect.cached(Effect.map(usersNavigation, navigation => new TeamsAdministrationNavService(navigation))),
      });
    }),
  );
}

export const authenticationAdministrationLayer = AuthenticationAdministration.layer.pipe(Layer.provide(Layer.mergeAll(
  Localization.layer, authenticationLayer, authenticationInteractionLayer, serverConfigurationFormsLayer, administrationViewsLayer, administrationScreenLayer, usersCatalogLayer, teamsLayer, projectCatalogLayer, optionsPanelLayer, CommonDialogs.layer, notificationsLayer,
)));

function fromAdministration<A>(select: (service: AuthenticationAdministration['Service']) => Effect.Effect<A>) {
  return factory(app => app.getEffectRuntime().runSync(select(app.getEffectService(AuthenticationAdministration))), App);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication-administration',
  effectLayer: authenticationAdministrationLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, fromAdministration(service => service.plugin))
      .addSingleton(Bootstrap, fromAdministration(service => service.createUserBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AuthenticationAdministration).userFormBase, App))
      .addSingleton(Bootstrap, fromAdministration(service => service.userOrigin))
      .addSingleton(Bootstrap, fromAdministration(service => service.userInfo))
      .addSingleton(Bootstrap, fromAdministration(service => service.userConnectionAccess))
      .addSingleton(Bootstrap, proxy(UsersAdministrationService))
      .addSingleton(Bootstrap, fromAdministration(service => service.teamOptions))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AuthenticationAdministration).locale, App))
      .addSingleton(Bootstrap, fromAdministration(service => service.grantedUsers))
      .addSingleton(Bootstrap, fromAdministration(service => service.grantedConnections))
      .addSingleton(TeamsAdministrationService, factory(app => app.getEffectService(AuthenticationAdministration).teams, App))
      .addSingleton(UsersTableOptionsPanelService, fromAdministration(service => service.usersPanel))
      .addSingleton(CreateUserService, fromAdministration(service => service.createUser))
      .addSingleton(AdministrationUsersManagementService, factory(app => app.getEffectService(AuthenticationAdministration).usersManagement, App))
      .addSingleton(UsersAdministrationService, fromAdministration(service => service.users))
      .addSingleton(UsersAdministrationNavigationService, fromAdministration(service => service.usersNavigation))
      .addSingleton(UserFormInfoPartService, factory(app => app.getEffectService(AuthenticationAdministration).userInfoPart, App))
      .addSingleton(TeamsTableOptionsPanelService, fromAdministration(service => service.teamsPanel))
      .addSingleton(AdministrationUserFormService, fromAdministration(service => service.userForm))
      .addSingleton(CreateTeamService, fromAdministration(service => service.createTeam))
      .addSingleton(TeamsAdministrationFormService, fromAdministration(service => service.teamForm))
      .addSingleton(TeamsAdministrationNavService, fromAdministration(service => service.teamsNavigation));
  },
});
