/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ServiceWorkerService } from '@cloudbeaver/core-browser';
import { Bootstrap, IPreloadService, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { PluginBrowserPreloadingBootstrap } from './PluginBrowserPreloadingBootstrap.js';
import { LocaleService } from './LocaleService.js';

export { PluginBrowserPreloadingBootstrap } from './PluginBrowserPreloadingBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-browser',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addSingleton(IPreloadService, provider => new PluginBrowserPreloadingBootstrap(provider.getService(ServiceWorkerService)));
  },
});
