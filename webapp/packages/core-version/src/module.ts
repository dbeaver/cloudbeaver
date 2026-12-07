/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { VersionService } from './VersionService.js';
import { VersionLocaleService } from './VersionLocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(VersionLocaleService);
      registerBootstrapSlot(provider => provider.getService(VersionLocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, VersionLocaleService);
    }

    serviceCollection.addSingleton(VersionService);
  },
});
