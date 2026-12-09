/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavigationTreeCache } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer } from '@cloudbeaver/core-navigation-tree/module';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { LocaleService } from './LocaleService.js';
import { NavigationTreeFiltersBootstrap } from './NavigationTreeFiltersBootstrap.js';

class NavigationTreeFiltersStartup extends Context.Service<NavigationTreeFiltersStartup, {
  readonly filters: Effect.Effect<NavigationTreeFiltersBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-navigation-tree-filters/NavigationTreeFiltersStartup') {
  static readonly layer = Layer.effect(
    NavigationTreeFiltersStartup,
    Effect.gen(function* makeNavigationTreeFiltersStartup() {
      const dialogs = yield* CommonDialogs;
      const menus = yield* Menus;
      const localization = yield* Localization;
      const tree = yield* NavigationTreeCache;
      const notifications = yield* Notifications;

      return NavigationTreeFiltersStartup.of({
        filters: yield* Effect.cached(Effect.gen(function* makeNavigationTreeFilters() {
          const resource = yield* tree.resource;
          const notificationService = yield* notifications.service;
          return new NavigationTreeFiltersBootstrap(dialogs, menus, localization, resource, notificationService);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-filters',
  effectLayer: NavigationTreeFiltersStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(CommonDialogs.layer, actionsAndMenusLayer, Localization.layer, navigationTreeLayer, notificationsLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeFiltersStartup).filters), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(NavigationTreeFiltersStartup).locale, App));
  },
});
