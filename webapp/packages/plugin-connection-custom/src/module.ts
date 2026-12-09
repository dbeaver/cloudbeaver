/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { ConnectionManagement } from '@cloudbeaver/core-connections';
import { connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { TreeSelection, treeSelectionLayer } from '@cloudbeaver/plugin-navigation-tree/module';

import { LocaleService } from './LocaleService.js';
import { CustomConnectionSettingsService } from './CustomConnectionSettingsService.js';
import { CustomConnectionPluginBootstrap } from './CustomConnectionPluginBootstrap.js';

export class CustomConnectionPreferences extends Context.Service<CustomConnectionPreferences, Effect.Effect<CustomConnectionSettingsService>>()(
  '@cloudbeaver/plugin-connection-custom/CustomConnectionPreferences',
) {
  static readonly layer = Layer.effect(
    CustomConnectionPreferences,
    Effect.gen(function* makeCustomConnectionPreferences() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      return yield* Effect.cached(Effect.sync(() => new CustomConnectionSettingsService(providers, catalog)));
    }),
  );
}

export const customConnectionPreferencesLayer = CustomConnectionPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

class CustomConnectionStartup extends Context.Service<CustomConnectionStartup, {
  readonly plugin: Effect.Effect<CustomConnectionPluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-connection-custom/CustomConnectionStartup') {
  static readonly layer = Layer.effect(
    CustomConnectionStartup,
    Effect.gen(function* makeCustomConnectionStartup() {
      const dialogs = yield* CommonDialogs;
      const projects = yield* ProjectCatalog;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const management = yield* ConnectionManagement;
      const preferences = yield* CustomConnectionPreferences;
      const selection = yield* TreeSelection;
      const tabs = yield* NavigationTabRegistry;
      const nodes = yield* NavNodeCatalog;
      const localization = yield* Localization;

      return CustomConnectionStartup.of({
        plugin: yield* Effect.cached(Effect.gen(function* makeCustomConnectionBootstrap() {
          const manager = yield* management.service;
          const settings = yield* preferences;
          const treeSelection = yield* selection;
          const navigationTabs = yield* tabs;
          return new CustomConnectionPluginBootstrap(dialogs, projects, menus, actions, manager, settings, treeSelection, navigationTabs, nodes);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-custom',
  effectLayer: CustomConnectionStartup.layer.pipe(
    Layer.provideMerge(customConnectionPreferencesLayer),
    Layer.provide(Layer.mergeAll(
      CommonDialogs.layer, projectCatalogLayer, actionsAndMenusLayer, connectionManagementLayer, treeSelectionLayer, navigationTabsLayer, navigationTreeLayer, Localization.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(CustomConnectionSettingsService))
      .addSingleton(Bootstrap, proxy(CustomConnectionPluginBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(CustomConnectionStartup).locale, App))
      .addSingleton(CustomConnectionPluginBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(CustomConnectionStartup).plugin), App))
      .addSingleton(CustomConnectionSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(CustomConnectionPreferences)), App));
  },
});
