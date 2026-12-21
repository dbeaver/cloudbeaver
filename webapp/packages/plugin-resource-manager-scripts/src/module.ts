/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { acquireResourceManager } from '@cloudbeaver/plugin-resource-manager/module';
import { acquireResourceDirectory } from '@cloudbeaver/core-resource-manager/module';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';

import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ResourceManagerScriptsService } from './ResourceManagerScriptsService.js';

class ScriptResources extends Context.Service<
  ScriptResources,
  {
    readonly directory: NonNullable<ReturnType<typeof acquireResourceDirectory>>['resource'];
    readonly manager: NonNullable<ReturnType<typeof acquireResourceManager>>['manager'];
  }
>()('cloudbeaver/ScriptResources') {}

class ScriptFiles extends Context.Service<ScriptFiles>()('cloudbeaver/ScriptFiles', {
  make: Effect.gen(function* acquireScripts() {
    const { settings, config } = yield* ProductSession;
    const { userData, userResource, configurationStorage, storage } = yield* ProductAuthentication;
    const ui = yield* ProductUI;
    const { directory, manager } = yield* ScriptResources;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new ResourceManagerScriptsSettingsService(settings.provider, settings.manager)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const scripts = new ResourceManagerScriptsService(userData, config, manager, directory, preferences, ui.sideBar, configurationStorage);

    return {
      scripts,
      preferences,
      ui,
      storage: storage.storage,
      manager,
      directory,
      bootstrap: new PluginBootstrap(userResource, ui.sideBar, scripts, ui.view.menus, ui.view.actions),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireScriptFiles(services?: ApplicationServices): ScriptFiles['Service'] | undefined {
  const ui = productUI(services);
  const directory = acquireResourceDirectory(services);
  const resources = acquireResourceManager(services);

  if (!services || !ui || !directory || !resources) {
    return undefined;
  }

  const inputs = Context.make(ScriptResources, { directory: directory.resource, manager: resources.manager }).pipe(
    Context.add(ProductUI, ui),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
  );

  return Context.get(ui.registration.acquire(ScriptFiles.layer, inputs), ScriptFiles);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager-scripts',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const files = acquireScriptFiles(services);

    if (registerBootstrapSlot && files) {
      serviceCollection
        .addTransient(ResourceManagerScriptsService, value(files.scripts))
        .addTransient(ResourceManagerScriptsSettingsService, value(files.preferences))
        .addTransient(PluginBootstrap, value(files.bootstrap));

      registerBootstrapSlot(() => {
        files.preferences.register();
        return files.bootstrap;
      });

      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(ResourceManagerScriptsService).addSingleton(ResourceManagerScriptsSettingsService, provider => {
      const service = new ResourceManagerScriptsSettingsService(
        provider.getService(SettingsProviderService),
        provider.getService(SettingsManagerService),
      );

      try {
        service.register();
      } catch (error) {
        service[Symbol.dispose]();
        throw error;
      }

      return service;
    });
  },
});
