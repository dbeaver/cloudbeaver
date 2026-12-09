/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AdministrationScreen } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { ActiveUser, AppAuthentication, AuthProviderCatalog, AuthProviderRegistry } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration, SessionActions, SessionData } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationScreens, ApplicationWindows } from '@cloudbeaver/core-routing';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';
import { AppNavigation } from '@cloudbeaver/core-ui';
import { appNavigationLayer } from '@cloudbeaver/core-ui/module';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { UserLoadingErrorDialogBootstrap } from './UserLoadingErrorDialogBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { AuthDialogService, AuthenticationDialogs } from './Dialog/AuthDialogService.js';
import { AuthenticationService } from './AuthenticationService.js';
import { AuthenticationLocaleService } from './AuthenticationLocaleService.js';

export class AuthenticationInteraction extends Context.Service<AuthenticationInteraction, Effect.Effect<AuthenticationService>>()(
  '@cloudbeaver/plugin-authentication/AuthenticationInteraction',
) {
  static readonly layer = Layer.effect(
    AuthenticationInteraction,
    Effect.gen(function* makeAuthenticationInteraction() {
      const screens = yield* ApplicationScreens;
      const auth = yield* AppAuthentication;
      const dialogs = yield* AuthenticationDialogs;
      const user = yield* ActiveUser;
      const notifications = yield* Notifications;
      const administration = yield* AdministrationScreen;
      const providers = yield* AuthProviderRegistry;
      const catalog = yield* AuthProviderCatalog;
      const session = yield* SessionData;
      const config = yield* ServerConfiguration;
      const windows = yield* ApplicationWindows;
      const sessionActions = yield* SessionActions;
      const navigation = yield* AppNavigation;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.gen(function* makeAuthenticationService() {
            const screen = yield* screens.service;
            const notificationService = yield* notifications.service;
            const administrationScreen = yield* administration;
            const actions = yield* sessionActions;
            const navigationService = yield* navigation.service;

            return new AuthenticationService(screen, auth, dialogs, user, notificationService, administrationScreen, providers, catalog, session, config, windows, actions, navigationService);
          }),
          service => Effect.sync(() => service.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export const authenticationInteractionLayer = AuthenticationInteraction.layer.pipe(
  Layer.provideMerge(AuthenticationDialogs.layer),
  Layer.provide(Layer.mergeAll(
    CommonDialogs.layer,
    screenServicesLayer,
    authenticationLayer,
    notificationsLayer,
    administrationScreenLayer,
    coreRootLayer,
    ApplicationWindows.layer,
    appNavigationLayer,
  )),
);

class AuthenticationStartup extends Context.Service<AuthenticationStartup, {
  readonly locale: AuthenticationLocaleService;
  readonly loadingError: Effect.Effect<UserLoadingErrorDialogBootstrap>;
  readonly menu: Effect.Effect<PluginBootstrap>;
}>()('@cloudbeaver/plugin-authentication/AuthenticationStartup') {
  static readonly layer = Layer.effect(
    AuthenticationStartup,
    Effect.gen(function* makeAuthenticationStartup() {
      const localization = yield* Localization;
      const user = yield* ActiveUser;
      const dialogs = yield* CommonDialogs;
      const notifications = yield* Notifications;
      const config = yield* ServerConfiguration;
      const interaction = yield* AuthenticationInteraction;
      const menus = yield* Menus;
      const scope = yield* Effect.scope;

      return AuthenticationStartup.of({
        locale: new AuthenticationLocaleService(localization),
        loadingError: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(notifications.service, service => new UserLoadingErrorDialogBootstrap(user, dialogs, service)),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        menu: yield* Effect.cached(Effect.map(interaction, service => new PluginBootstrap(config, service, user, menus))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication',
  effectLayer: AuthenticationStartup.layer.pipe(
    Layer.provideMerge(authenticationInteractionLayer),
    Layer.provide(Layer.mergeAll(Localization.layer, authenticationLayer, CommonDialogs.layer, notificationsLayer, coreRootLayer, actionsAndMenusLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AuthenticationStartup).locale, App))
      .addSingleton(Bootstrap, proxy(UserLoadingErrorDialogBootstrap))
      .addSingleton(Bootstrap, proxy(PluginBootstrap))
      .addSingleton(Bootstrap, proxy(AuthenticationService))
      .addSingleton(UserLoadingErrorDialogBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthenticationStartup).loadingError), App))
      .addSingleton(PluginBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthenticationStartup).menu), App))
      .addSingleton(AuthDialogService, factory(app => app.getEffectService(AuthenticationDialogs), App))
      .addSingleton(AuthenticationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AuthenticationInteraction)), App));
  },
});
