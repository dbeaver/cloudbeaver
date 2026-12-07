/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { ConnectionsAdministrationTabService } from './ConnectionsAdministrationTabService.js';
import { ConnectionsAdministrationNavService } from './ConnectionsAdministrationNavService.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionsAdministrationServiceBootstrap } from './ConnectionsAdministrationServiceBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(ConnectionsAdministrationServiceBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ConnectionsAdministrationServiceBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, ConnectionsAdministrationServiceBootstrap);
    }

    serviceCollection.addSingleton(ConnectionsAdministrationTabService).addSingleton(ConnectionsAdministrationNavService);
  },
});
