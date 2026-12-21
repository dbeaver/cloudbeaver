/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { acquireQueryViewer } from '@cloudbeaver/plugin-data-viewer/module';
import { registerLocale } from './LocaleService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { DataExportService } from './DataExportService.js';
import { DataExportMenuService } from './DataExportMenuService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-export',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const queries = acquireQueryViewer(services);

    if (registerBootstrapSlot && services && ui && queries) {
      const { connectionResource } = Context.getUnsafe(services, ProductConnections);
      const { effects } = Context.getUnsafe(services, ProductSession);
      const menu = new DataExportMenuService(ui.dialogs, ui.view.actions, ui.view.menus, ui.localization, queries.viewer, connectionResource);
      const bootstrap = new PluginBootstrap(menu);
      serviceCollection
        .addTransient(PluginBootstrap, value(bootstrap))
        .addTransient(DataExportMenuService, value(menu))
        .addTransient(DataExportService, value(new DataExportService(ui.notifications, effects)));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, PluginBootstrap);
    }

    serviceCollection.addSingleton(DataExportMenuService).addSingleton(DataExportService);
  },
});
