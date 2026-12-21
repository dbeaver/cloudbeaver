/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { acquireAdministrationConfiguration } from '@cloudbeaver/plugin-administration/module';
import { acquireLogin } from '@cloudbeaver/plugin-authentication/module';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './AuthenticationLocaleService.js';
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

class AdministrationInputs extends Context.Service<
  AdministrationInputs,
  {
    readonly configuration: NonNullable<ReturnType<typeof acquireAdministrationConfiguration>>;
    readonly login: NonNullable<ReturnType<typeof acquireLogin>>['authentication'];
  }
>()('cloudbeaver/AuthenticationAdministrationInputs') {}

class AdministrationForms extends Context.Service<AdministrationForms>()('cloudbeaver/AdministrationForms', {
  make: Effect.gen(function* createAdministrationForms() {
    const { localization, notifications, optionsPanel, dialogs } = yield* ProductUI;
    const { info } = yield* ProductProjects;
    const { effects, config } = yield* ProductSession;
    const { providers, roles } = yield* ProductAuthentication;
    const { configuration, login } = yield* AdministrationInputs;
    const { admin, navigation, form } = configuration;
    const users = new AdministrationUserFormService(localization, notifications, effects, config, roles);
    const teams = new TeamsAdministrationFormService(localization, notifications, effects);
    const userPage = new UsersAdministrationService(admin.service, effects);
    const teamPage = new TeamsAdministrationService();
    const userNavigation = new UsersAdministrationNavigationService(admin.screen);
    const management = new AdministrationUsersManagementService();
    const userPanel = new UsersTableOptionsPanelService(optionsPanel);
    const teamPanel = new TeamsTableOptionsPanelService(optionsPanel);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        optionsPanel.closeTask.removeNext(userPanel.onClose);
        optionsPanel.closeTask.removeNext(teamPanel.onClose);
      }),
    );

    const createUser = yield* Effect.acquireRelease(
      Effect.sync(() => new CreateUserService(users, optionsPanel, dialogs)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    const createTeam = yield* Effect.acquireRelease(
      Effect.sync(() => new CreateTeamService(teams, optionsPanel, dialogs)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    return {
      users,
      teams,
      userPage,
      teamPage,
      userNavigation,
      management,
      userPanel,
      teamPanel,
      createUser,
      createTeam,
      teamNavigation: new TeamsAdministrationNavService(userNavigation),
      userInfo: new UserFormInfoPartService(),
      plugin: new PluginBootstrap(navigation, login, teamPage, form),
      create: new CreateUserBootstrap(providers, userPage, management),
      base: new UserFormBaseBootstrap(),
      origin: new UserFormOriginPartBootstrap(users),
      info: new UserFormInfoPartBootstrap(users),
      access: new UserFormConnectionAccessPartBootstrap(users, info),
      options: new TeamOptionsTabService(teams),
      grantedUsers: new GrantedUsersTabService(teams),
      grantedConnections: new GrantedConnectionsTabService(info, teams),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAdministrationForms(services?: ApplicationServices): AdministrationForms['Service'] | undefined {
  const ui = productUI(services);
  const configuration = acquireAdministrationConfiguration(services);
  const login = acquireLogin(services);

  if (!services || !ui || !configuration || !login) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(AdministrationInputs, { configuration, login: login.authentication }),
  );

  return Context.get(ui.registration.acquire(AdministrationForms.layer, inputs), AdministrationForms);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const forms = acquireAdministrationForms(services);

    if (registerBootstrapSlot && forms) {
      serviceCollection
        .addTransient(PluginBootstrap, value(forms.plugin))
        .addTransient(CreateUserBootstrap, value(forms.create))
        .addTransient(UsersAdministrationService, value(forms.userPage))
        .addTransient(TeamsAdministrationService, value(forms.teamPage))
        .addTransient(AdministrationUsersManagementService, value(forms.management))
        .addTransient(UsersAdministrationNavigationService, value(forms.userNavigation))
        .addTransient(TeamsAdministrationNavService, value(forms.teamNavigation))
        .addTransient(UsersTableOptionsPanelService, value(forms.userPanel))
        .addTransient(TeamsTableOptionsPanelService, value(forms.teamPanel))
        .addTransient(CreateUserService, value(forms.createUser))
        .addTransient(CreateTeamService, value(forms.createTeam))
        .addTransient(UserFormInfoPartService, value(forms.userInfo))
        .addTransient(AdministrationUserFormService, value(forms.users))
        .addTransient(TeamsAdministrationFormService, value(forms.teams));

      registerBootstrapSlot(() => forms.plugin);
      registerBootstrapSlot(() => forms.create);
      registerBootstrapSlot(() => forms.base);
      registerBootstrapSlot(() => forms.origin);
      registerBootstrapSlot(() => forms.info);
      registerBootstrapSlot(() => forms.access);
      registerBootstrapSlot(() => forms.userPage);
      registerBootstrapSlot(() => forms.options);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => forms.grantedUsers);
      registerBootstrapSlot(() => forms.grantedConnections);

      return;
    } else {
      serviceCollection
        .addSingleton(AdministrationUserFormService)
        .addSingleton(TeamsAdministrationFormService)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, CreateUserBootstrap)
        .addSingleton(Bootstrap, UserFormBaseBootstrap)
        .addSingleton(Bootstrap, UserFormOriginPartBootstrap)
        .addSingleton(Bootstrap, UserFormInfoPartBootstrap)
        .addSingleton(Bootstrap, UserFormConnectionAccessPartBootstrap)
        .addSingleton(Bootstrap, proxy(UsersAdministrationService))
        .addSingleton(Bootstrap, TeamOptionsTabService)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, GrantedUsersTabService)
        .addSingleton(Bootstrap, GrantedConnectionsTabService);
    }

    serviceCollection
      .addSingleton(TeamsAdministrationService)
      .addSingleton(UsersTableOptionsPanelService)
      .addSingleton(CreateUserService)
      .addSingleton(AdministrationUsersManagementService)
      .addSingleton(UsersAdministrationService)
      .addSingleton(UsersAdministrationNavigationService)
      .addSingleton(UserFormInfoPartService)
      .addSingleton(TeamsTableOptionsPanelService)

      .addSingleton(CreateTeamService)

      .addSingleton(TeamsAdministrationNavService);
  },
});
