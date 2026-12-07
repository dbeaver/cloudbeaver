/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ConnectionSearchService } from './Search/ConnectionSearchService.js';
import { SearchConnectionPluginBootstrap } from './SearchConnectionPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionSearchSettingsService } from './ConnectionSearchSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-search',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection
      .addSingleton(ConnectionSearchSettingsService, provider => {
        const service = new ConnectionSearchSettingsService(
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
      })
      .addSingleton(ConnectionSearchService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(SearchConnectionPluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(SearchConnectionPluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, SearchConnectionPluginBootstrap).addSingleton(Bootstrap, LocaleService);
    }
  },
});
