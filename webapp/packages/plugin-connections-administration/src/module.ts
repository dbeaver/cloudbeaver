/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ConnectionFormAccessTabBootstrap } from './ConnectionFormAccess/ConnectionFormAccessTabBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(ConnectionFormAccessTabBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ConnectionFormAccessTabBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService);
      serviceCollection.addSingleton(Bootstrap, ConnectionFormAccessTabBootstrap);
    }
  },
});
