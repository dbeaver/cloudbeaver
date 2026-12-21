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
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { acquireSqlWorkspace } from '@cloudbeaver/plugin-sql-editor/module';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SettingsProviderService, SettingsResolverService } from '@cloudbeaver/core-settings';
import { SqlEditorScreenSettingsService } from './SqlEditorScreenSettingsService.js';
import { SqlEditorScreenBootstrap } from './Screen/SqlEditorScreenBootstrap.js';
import { SqlEditorScreenService } from './Screen/SqlEditorScreenService.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-screen',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);

    if (registerBootstrapSlot && services && ui) {
      const { settings } = Context.getUnsafe(services, ProductSession);
      const { screens } = Context.getUnsafe(services, ProductRouting);
      const { models, sources, editor, queries } = acquireSqlWorkspace(services);
      const preferences = new SqlEditorScreenSettingsService(settings.provider, settings.resolver);
      ui.registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => preferences[Symbol.dispose]()))), Context.empty());
      const screen = new SqlEditorScreenService(screens, preferences, models, sources, editor, queries);
      const service = new PluginBootstrap(ui.view.actions, ui.view.bindings, screen, ui.notifications, ui.view.menus, sources, preferences);
      const bootstrap = new SqlEditorScreenBootstrap(screens, screen);
      serviceCollection
        .addTransient(SqlEditorScreenService, value(screen))
        .addTransient(SqlEditorScreenSettingsService, value(preferences))
        .addTransient(PluginBootstrap, value(service))
        .addTransient(SqlEditorScreenBootstrap, value(bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        preferences.register();
        return {
          register: () => service.register(binding => registerKeyBindingHandler(ui.registration, binding)),
          load: () => service.load(),
        };
      });

      registerBootstrapSlot(() => bootstrap);

      return;
    } else {
      serviceCollection
        .addSingleton(SqlEditorScreenService)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, SqlEditorScreenBootstrap);
    }

    serviceCollection.addSingleton(SqlEditorScreenSettingsService, provider => {
      const service = new SqlEditorScreenSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsResolverService));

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
