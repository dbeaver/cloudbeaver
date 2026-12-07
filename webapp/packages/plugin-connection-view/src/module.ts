/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { ConnectionViewPluginBootstrap } from './ConnectionViewPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionViewService } from './ConnectionViewService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-view',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(ConnectionViewPluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(ConnectionViewPluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, ConnectionViewPluginBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addSingleton(ConnectionViewService);
  },
});
