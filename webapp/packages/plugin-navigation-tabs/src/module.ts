/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AppScreenService } from '@cloudbeaver/core-app';
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';
import { NavigationTabsService } from './NavigationTabs/NavigationTabsService.js';
import { resolveNavigationTabsService } from './NavigationTabs/navigationTabsRegistration.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tabs',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (!registerBootstrapSlot) {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(NavigationTabsSettingsService)
        .addSingleton(NavigationTabsService, resolveNavigationTabsService)
        .addSingleton(Bootstrap, PluginBootstrap);

      return;
    }

    serviceCollection
      .addSingleton(LocaleService)
      .addSingleton(NavigationTabsSettingsService)
      .addSingleton(NavigationTabsService, resolveNavigationTabsService)
      .addSingleton(PluginBootstrap, provider => {
        const appScreen = provider.getService(AppScreenService);
        const settings = provider.getService(NavigationTabsSettingsService);

        return new PluginBootstrap(appScreen, settings, () => [
          provider.getService(UserInfoResource).onUserChange,
          provider.getService(NavigationTabsService),
          settings,
        ]);
      });

    registerBootstrapSlot(provider => provider.getService(LocaleService));
    registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
  },
});
