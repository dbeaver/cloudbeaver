/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { DevToolsService } from './DevToolsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-devtools',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection.addSingleton(DevToolsService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(PluginBootstrap);
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
