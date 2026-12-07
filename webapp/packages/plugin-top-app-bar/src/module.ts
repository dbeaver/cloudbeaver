/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';

import { TopNavService } from './TopNavBar/TopNavService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-top-app-bar',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(PluginBootstrap);
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(PluginBootstrap);

        return {
          register: () =>
            bootstrap.registerWithTopNavBar(provider, provider.getService(TopNavService).placeholder, provider.getService(SessionExpireService)),
          load: () => bootstrap.load(),
        };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap);
    }

    serviceCollection.addSingleton(TopNavService);
  },
});
