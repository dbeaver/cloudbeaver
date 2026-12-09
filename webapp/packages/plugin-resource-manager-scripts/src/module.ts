/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { ActiveUser, UserConfigurationPersistence, UserDataRegistry } from '@cloudbeaver/core-authentication';
import { authenticationLayer, userConfigurationPersistenceLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ManagedResources, managedResourcesLayer } from '@cloudbeaver/core-resource-manager/module';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppRightSidebar } from '@cloudbeaver/core-ui';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ResourceManagerAccess, resourceManagerAccessLayer } from '@cloudbeaver/plugin-resource-manager/module';

import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceManagerScriptsService } from './ResourceManagerScriptsService.js';

export class ResourceScriptPreferences extends Context.Service<ResourceScriptPreferences, Effect.Effect<ResourceManagerScriptsSettingsService>>()(
  '@cloudbeaver/plugin-resource-manager-scripts/ResourceScriptPreferences',
) {
  static readonly layer = Layer.effect(
    ResourceScriptPreferences,
    Effect.gen(function* makeResourceScriptPreferences() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;

      return yield* Effect.cached(Effect.sync(() => new ResourceManagerScriptsSettingsService(providers, catalog)));
    }),
  );
}

export class ResourceScripts extends Context.Service<ResourceScripts, Effect.Effect<ResourceManagerScriptsService>>()(
  '@cloudbeaver/plugin-resource-manager-scripts/ResourceScripts',
) {
  static readonly layer = Layer.effect(
    ResourceScripts,
    Effect.gen(function* makeResourceScripts() {
      const users = yield* UserDataRegistry;
      const configuration = yield* ServerConfiguration;
      const access = yield* ResourceManagerAccess;
      const resources = yield* ManagedResources;
      const preferences = yield* ResourceScriptPreferences;
      const sidebar = yield* AppRightSidebar;
      const persistence = yield* UserConfigurationPersistence;

      return yield* Effect.cached(
        Effect.gen(function* makeResourceManagerScriptsService() {
          const userData = yield* users.service;
          const resourceManager = yield* resources;
          const settings = yield* preferences;
          const storage = yield* persistence.storage;

          return new ResourceManagerScriptsService(userData, configuration, access, resourceManager, settings, sidebar, storage);
        }),
      );
    }),
  );
}

export const resourceScriptsLayer = ResourceScripts.layer.pipe(
  Layer.provideMerge(ResourceScriptPreferences.layer),
  Layer.provide(
    Layer.mergeAll(
      userDataLayer,
      coreRootLayer,
      resourceManagerAccessLayer,
      managedResourcesLayer,
      settingsServicesLayer,
      AppRightSidebar.layer,
      userConfigurationPersistenceLayer,
    ),
  ),
);

class ResourceScriptsStartup extends Context.Service<
  ResourceScriptsStartup,
  { readonly plugin: Effect.Effect<PluginBootstrap>; readonly locale: LocaleService }
>()('@cloudbeaver/plugin-resource-manager-scripts/ResourceScriptsStartup') {
  static readonly layer = Layer.effect(
    ResourceScriptsStartup,
    Effect.gen(function* makeResourceScriptsStartup() {
      const scripts = yield* ResourceScripts;
      const user = yield* ActiveUser;
      const sidebar = yield* AppRightSidebar;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const localization = yield* Localization;

      return ResourceScriptsStartup.of({
        plugin: yield* Effect.cached(Effect.map(scripts, service => new PluginBootstrap(user, sidebar, service, menus, actions))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager-scripts',
  effectLayer: ResourceScriptsStartup.layer.pipe(
    Layer.provideMerge(resourceScriptsLayer),
    Layer.provide(Layer.mergeAll(authenticationLayer, AppRightSidebar.layer, actionsAndMenusLayer, Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ResourceManagerScriptsSettingsService))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceScriptsStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceScriptsStartup).locale, App))
      .addSingleton(ResourceManagerScriptsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceScripts)), App))
      .addSingleton(ResourceManagerScriptsSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceScriptPreferences)), App));
  },
});
