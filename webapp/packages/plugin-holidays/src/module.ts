/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { HolidaysService } from './HolidaysService.js';
import { ChristmasService } from './Christmas/ChristmasService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-holidays',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => provider.getService(ChristmasService));
      registerBootstrapSlot(provider => provider.getService(HolidaysService));
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(ChristmasService)).addSingleton(Bootstrap, proxy(HolidaysService));
    }

    serviceCollection.addSingleton(ChristmasService).addSingleton(HolidaysService);
  },
});
