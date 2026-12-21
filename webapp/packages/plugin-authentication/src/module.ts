/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';

import { UserLoadingErrorDialogBootstrap } from './UserLoadingErrorDialogBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { AuthDialogService } from './Dialog/AuthDialogService.js';
import { AuthenticationService } from './AuthenticationService.js';
import { registerLocale } from './AuthenticationLocaleService.js';
import { acquireAuthenticationEvents } from './AuthenticationEvents.js';

class Login extends Context.Service<Login>()('cloudbeaver/Login', {
  make: Effect.gen(function* acquireLogin() {
    const ui = yield* ProductUI;
    const { userResource, auth, providers } = yield* ProductAuthentication;
    const { config, actions, effects } = yield* ProductSession;
    const { screens, windows } = yield* ProductRouting;
    const screen = yield* LoginScreen;
    const dialogs = new AuthDialogService(ui.dialogs);
    const events = acquireAuthenticationEvents(ui.registration, ui.navigation.navigationTask, () => userResource.isAnonymous());
    const authentication = new AuthenticationService(
      screens,
      auth,
      dialogs,
      userResource,
      ui.notifications,
      screen,
      providers,
      effects,
      config,
      windows,
      actions,
      ui.navigation,
      events,
    );

    yield* Effect.addFinalizer(() => Effect.sync(() => authentication[Symbol.dispose]()));
    const errors = yield* Effect.acquireRelease(
      Effect.sync(() => new UserLoadingErrorDialogBootstrap(userResource, ui.dialogs, ui.notifications)),
      service => Effect.promise(() => service[Symbol.asyncDispose]()),
    );

    return {
      authentication,
      notifications: ui.notifications,
      screens,
      userResource,
      dialogs,
      errors,
      menu: new PluginBootstrap(config, authentication, userResource, ui.view.menus),
      startup: { register: () => authentication.registerWithAdministrationPermissions(ui.registration), load: () => authentication.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

class LoginScreen extends Context.Service<LoginScreen, NonNullable<ReturnType<typeof acquireAdministrationScreen>>['screen']>()(
  'cloudbeaver/LoginScreen',
) {}

export function acquireLogin(services?: ApplicationServices): Login['Service'] | undefined {
  const ui = productUI(services);
  const admin = acquireAdministrationScreen(services);

  if (!services || !ui || !admin) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(LoginScreen, admin.screen),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)),
  );

  return Context.get(ui.registration.acquire(Login.layer, inputs), Login);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication',
  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const login = acquireLogin(services);

    if (registerBootstrapSlot && login) {
      serviceCollection
        .addTransient(AuthenticationService, value(login.authentication))
        .addTransient(AuthDialogService, value(login.dialogs))
        .addTransient(UserLoadingErrorDialogBootstrap, value(login.errors))
        .addTransient(PluginBootstrap, value(login.menu));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => login.errors);
      registerBootstrapSlot(() => login.menu);
      registerBootstrapSlot(() => login.startup);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(UserLoadingErrorDialogBootstrap))
        .addSingleton(Bootstrap, proxy(PluginBootstrap))
        .addSingleton(Bootstrap, proxy(AuthenticationService))
        .addSingleton(UserLoadingErrorDialogBootstrap)
        .addSingleton(PluginBootstrap)
        .addSingleton(AuthDialogService)
        .addSingleton(AuthenticationService);
    }
  },
});
