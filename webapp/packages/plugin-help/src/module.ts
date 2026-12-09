/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AppScreenAreas, SkipNavigation } from '@cloudbeaver/core-app';
import { BrowserStorage } from '@cloudbeaver/core-browser';
import { browserStorageLayer } from '@cloudbeaver/core-browser/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ApplicationScreens } from '@cloudbeaver/core-routing';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class HelpStartup extends Context.Service<HelpStartup, {
  readonly plugin: Effect.Effect<PluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-help/HelpStartup') {
  static readonly layer = Layer.effect(
    HelpStartup,
    Effect.gen(function* makeHelpStartup() {
      const menus = yield* Menus;
      const screens = yield* ApplicationScreens;
      const actions = yield* Actions;
      const dialogs = yield* CommonDialogs;
      const notifications = yield* Notifications;
      const storage = yield* BrowserStorage;
      const tabs = yield* NavigationTabRegistry;
      const skipNavigation = yield* SkipNavigation;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      return HelpStartup.of({
        plugin: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeHelpBootstrap() {
              const screen = yield* screens.service;
              const notificationService = yield* notifications.service;
              const browserStorage = yield* storage.service;
              const navigationTabs = yield* tabs;
              return new PluginBootstrap(menus, screen, actions, dialogs, notificationService, browserStorage, navigationTabs, skipNavigation);
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-help',
  effectLayer: HelpStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(
      actionsAndMenusLayer, screenServicesLayer, CommonDialogs.layer, notificationsLayer, browserStorageLayer, navigationTabsLayer, SkipNavigation.layer.pipe(Layer.provide(AppScreenAreas.layer)), Localization.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(HelpStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(HelpStartup).locale, App));
  },
});
