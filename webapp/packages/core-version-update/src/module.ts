/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { VersionUpdateLocaleService } from './LocaleService.js';
import { VersionUpdateService } from './VersionUpdateService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version-update',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection.addSingleton(VersionUpdateService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(VersionUpdateLocaleService);
      registerBootstrapSlot(provider => provider.getService(VersionUpdateLocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, VersionUpdateLocaleService);
    }
  },
});
