/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { acquireApplicationScreen } from '@cloudbeaver/core-app/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { Context } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';
import { NavigationTabsService } from './NavigationTabs/NavigationTabsService.js';
import { acquireNavigationTabs } from './NavigationTabs/navigationTabsRegistration.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

export { acquireNavigationTabs };

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tabs',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tabs = acquireNavigationTabs(services);
    const app = acquireApplicationScreen(services);

    if (!registerBootstrapSlot || !tabs || !app || !services) {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(NavigationTabsSettingsService)
        .addSingleton(NavigationTabsService)
        .addSingleton(Bootstrap, PluginBootstrap);

      return;
    }

    const { settings } = Context.getUnsafe(services, ProductSession);
    const preferences = new NavigationTabsSettingsService(settings.provider, settings.manager);
    serviceCollection.addTransient(NavigationTabsService, value(tabs)).addTransient(NavigationTabsSettingsService, value(preferences));
    registerBootstrapSlot(registerLocale);
    registerBootstrapSlot(() => new PluginBootstrap(app.screen, preferences, () => [tabs, preferences]));
  },
});
