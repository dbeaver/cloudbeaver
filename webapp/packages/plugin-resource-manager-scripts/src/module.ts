/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';

import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceManagerScriptsService } from './ResourceManagerScriptsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager-scripts',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(PluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, LocaleService);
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
