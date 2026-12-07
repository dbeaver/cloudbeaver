/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { DataImportService } from './DataImportService.js';
import { DataImportSettingsService } from './DataImportSettingsService.js';
import { DataImportBootstrap } from './DataImportBootstrap.js';

// force registration after export plugin
import '@cloudbeaver/plugin-data-export';
export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-import',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(DataImportBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(DataImportBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, DataImportBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addSingleton(DataImportService).addSingleton(DataImportSettingsService);
  },
});
