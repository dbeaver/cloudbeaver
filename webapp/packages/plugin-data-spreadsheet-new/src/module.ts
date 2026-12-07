/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { LocaleService } from './LocaleService.js';
import { SpreadsheetBootstrap } from './SpreadsheetBootstrap.js';
import { DataGridSettingsService } from './DataGridSettingsService.js';
import { DataGridContextMenuSaveContentService } from './DataGrid/DataGridContextMenu/DataGridContextMenuSaveContentService.js';
import { DataGridContextMenuOrderService } from './DataGrid/DataGridContextMenu/DataGridContextMenuOrderService.js';
import { DataGridContextMenuFilterService } from './DataGrid/DataGridContextMenu/DataGridContextMenuFilter/DataGridContextMenuFilterService.js';
import { DataGridContextMenuCellEditingService } from './DataGrid/DataGridContextMenu/DataGridContextMenuCellEditingService.js';
import { DataGridContextMenuGenerateSqlService } from './DataGrid/DataGridContextMenu/DataGridContextMenuGenerateSqlService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-spreadsheet-new',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(SpreadsheetBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(SpreadsheetBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, SpreadsheetBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection
      .addSingleton(DataGridContextMenuCellEditingService)
      .addSingleton(DataGridSettingsService, provider => {
        const service = new DataGridSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(DataGridContextMenuSaveContentService)
      .addSingleton(DataGridContextMenuGenerateSqlService)
      .addSingleton(DataGridContextMenuOrderService)
      .addSingleton(DataGridContextMenuFilterService);
  },
});
