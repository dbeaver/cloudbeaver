/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocalizationService } from './LocalizationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-localization',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => provider.getService(LocalizationService));
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(LocalizationService));
    }

    serviceCollection.addSingleton(LocalizationService);
  },
});
