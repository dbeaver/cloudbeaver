/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { NetworkHandlerCatalogAccess } from './Effect/compatibility/NetworkHandlerCatalogAccess.js';
import { NetworkHandlerTest } from './NetworkHandlerTest.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-network-handlers',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection.addSingleton(NetworkHandlerCatalogAccess);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(NetworkHandlerTest).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(NetworkHandlerCatalogAccess));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(NetworkHandlerCatalogAccess))
        .addSingleton(NetworkHandlerTest)
        .addSingleton(Bootstrap, LocaleService);
    }
  },
});
