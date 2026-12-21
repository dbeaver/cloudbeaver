/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductEvents } from '@cloudbeaver/core-events/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { acquireSqlGenerators } from '@cloudbeaver/plugin-sql-generator/module';
import { acquireViewerPresentations, acquireQueryViewer } from '@cloudbeaver/plugin-data-viewer/module';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { registerLocale } from './LocaleService.js';
import { SpreadsheetBootstrap } from './SpreadsheetBootstrap.js';
import { DataGridSettingsService } from './DataGridSettingsService.js';
import { DataGridContextMenuSaveContentService } from './DataGrid/DataGridContextMenu/DataGridContextMenuSaveContentService.js';
import { DataGridContextMenuOrderService } from './DataGrid/DataGridContextMenu/DataGridContextMenuOrderService.js';
import { DataGridContextMenuFilterService } from './DataGrid/DataGridContextMenu/DataGridContextMenuFilter/DataGridContextMenuFilterService.js';
import { DataGridContextMenuCellEditingService } from './DataGrid/DataGridContextMenu/DataGridContextMenuCellEditingService.js';
import { DataGridContextMenuGenerateSqlService } from './DataGrid/DataGridContextMenu/DataGridContextMenuGenerateSqlService.js';

class GridPreferences extends Context.Service<GridPreferences, DataGridSettingsService>()('cloudbeaver/GridPreferences') {}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-spreadsheet-new',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const sql = acquireSqlGenerators(services);
    const queries = acquireQueryViewer(services);
    const viewer = acquireViewerPresentations(services);

    if (registerBootstrapSlot && services && ui && sql && queries && viewer) {
      const { actions, menus } = ui.view;
      const { exceptions, notifications } = Context.getUnsafe(services, ProductEvents);
      const layer = Layer.effect(
        GridPreferences,
        Effect.acquireRelease(
          Effect.sync(() => new DataGridSettingsService(sql.settings.provider, sql.settings.manager)),
          owner => Effect.sync(() => owner[Symbol.dispose]()),
        ),
      );

      const preferences = Context.get(ui.registration.acquire(layer, Context.empty()), GridPreferences);
      const order = new DataGridContextMenuOrderService(actions, menus);
      const filter = new DataGridContextMenuFilterService(ui.dialogs, ui.clipboard, actions, menus, ui.localization);
      const cells = new DataGridContextMenuCellEditingService(actions, ui.localization, menus);
      const save = new DataGridContextMenuSaveContentService(notifications, queries.viewer, actions, menus);
      const generate = new DataGridContextMenuGenerateSqlService(
        actions,
        menus,
        sql.generation,
        notifications,
        sql.catalog,
        sql.requests,
        ui.localization,
        sql.navTreeResource,
      );

      const bootstrap = new SpreadsheetBootstrap(viewer.presentations, preferences, order, filter, cells, save, generate, actions, menus, exceptions);
      serviceCollection
        .addTransient(SpreadsheetBootstrap, value(bootstrap))
        .addTransient(DataGridSettingsService, value(preferences))
        .addTransient(DataGridContextMenuOrderService, value(order))
        .addTransient(DataGridContextMenuFilterService, value(filter))
        .addTransient(DataGridContextMenuCellEditingService, value(cells))
        .addTransient(DataGridContextMenuSaveContentService, value(save))
        .addTransient(DataGridContextMenuGenerateSqlService, value(generate));

      registerBootstrapSlot(() => {
        preferences.register();
        return bootstrap;
      });

      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, SpreadsheetBootstrap).addSingleton(Bootstrap, registerLocale);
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
