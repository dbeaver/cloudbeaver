/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { acquireApplicationScreen } from '@cloudbeaver/core-app/module';
import { productUI } from '@cloudbeaver/core-ui/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ToolsPanelSettingsService } from './ToolsPanelSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ToolsPanelService } from './ToolsPanel/ToolsPanelService.js';
import { registerLocale } from './LocaleService.js';

class ToolsPanel extends Context.Service<ToolsPanel>()('cloudbeaver/ToolsPanel', {
  make: Effect.gen(function* acquirePanel() {
    const { settings } = yield* ProductSession;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new ToolsPanelSettingsService(settings.provider, settings.manager)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    preferences.register();

    return { preferences, panel: new ToolsPanelService(preferences) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireToolsPanel(services?: ApplicationServices): ToolsPanel['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!services || !registration) {
    return undefined;
  }

  return Context.get(registration.acquire(ToolsPanel.layer, Context.make(ProductSession, Context.getUnsafe(services, ProductSession))), ToolsPanel);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-tools-panel',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tools = acquireToolsPanel(services);
    const app = acquireApplicationScreen(services);
    const ui = productUI(services);

    if (registerBootstrapSlot && tools && app && ui) {
      serviceCollection.addTransient(ToolsPanelService, value(tools.panel)).addTransient(ToolsPanelSettingsService, value(tools.preferences));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new PluginBootstrap(app.screen, ui.view.menus, tools.panel));

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, PluginBootstrap);
    }

    serviceCollection
      .addSingleton(ToolsPanelSettingsService, provider => {
        const service = new ToolsPanelSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(ToolsPanelService);
  },
});
