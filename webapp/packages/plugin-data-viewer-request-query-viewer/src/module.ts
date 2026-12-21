/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireTableViewer, acquireQueryViewer } from '@cloudbeaver/plugin-data-viewer/module';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { DataViewerRequestQueryViewerBootstrap } from './DataViewerRequestQueryViewerBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { DataViewerRequestQueryViewerSettingsService } from './DataViewerRequestQueryViewerSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-request-query-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const table = acquireTableViewer(services);
    const queries = acquireQueryViewer(services);

    if (registerBootstrapSlot && table && queries) {
      const preferences = new DataViewerRequestQueryViewerSettingsService(queries.settingsProvider);
      const bootstrap = new DataViewerRequestQueryViewerBootstrap(table.header, preferences);
      serviceCollection
        .addTransient(DataViewerRequestQueryViewerSettingsService, value(preferences))
        .addTransient(DataViewerRequestQueryViewerBootstrap, value(bootstrap));

      registerBootstrapSlot(() => bootstrap);
      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(DataViewerRequestQueryViewerBootstrap)).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(DataViewerRequestQueryViewerBootstrap).addSingleton(DataViewerRequestQueryViewerSettingsService);
  },
});
