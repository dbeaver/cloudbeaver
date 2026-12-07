/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  proxy,
  type IServiceProvider,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { SettingsManagerService } from '@cloudbeaver/core-settings';
import { ThemeSettingsService } from './ThemeSettingsService.js';
import { ThemeSettingsManagementService } from './ThemeSettingsManagementService.js';
import { ThemeSettingsActivation } from './ThemeSettingsRegistration.js';
import { ThemeService } from './ThemeService.js';
import { LocaleService } from './LocaleService.js';
import { SystemThemeService } from './SystemThemeService.js';

function activateThemeSettings(provider: IServiceProvider) {
  const themeService = provider.getService(ThemeService);
  const settingsManagerService = provider.getService(SettingsManagerService);
  const [activation] = provider.getServices(ThemeSettingsActivation);

  if (activation) {
    activation.activate({ themeService, settingsManagerService });
    return activation;
  }

  const service = new ThemeSettingsManagementService(themeService, settingsManagerService);

  service.register();

  return service;
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-theming',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(ThemeService));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(SystemThemeService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(ThemeService))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(SystemThemeService));
    }

    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        const themeService = provider.getService(ThemeService);
        const settingsManagerService = provider.getService(SettingsManagerService);
        provider.getService(ThemeSettingsActivation).activate({ themeService, settingsManagerService });
      });
    } else {
      serviceCollection.addSingleton(Dependency, activateThemeSettings);
    }

    serviceCollection.addSingleton(SystemThemeService).addSingleton(ThemeSettingsService).addSingleton(ThemeService);
  },
});
