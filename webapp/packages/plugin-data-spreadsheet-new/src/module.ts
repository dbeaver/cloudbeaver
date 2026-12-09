/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { ExceptionCapture, Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer } from '@cloudbeaver/core-navigation-tree/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppClipboard } from '@cloudbeaver/core-ui';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { DataPresentations, DataViewerAccess } from '@cloudbeaver/plugin-data-viewer';
import { dataViewerServicesLayer } from '@cloudbeaver/plugin-data-viewer/module';
import { SqlGeneratorCatalog, SqlGeneratorStartup, sqlGeneratorLayer } from '@cloudbeaver/plugin-sql-generator/module';

import { LocaleService } from './LocaleService.js';
import { SpreadsheetBootstrap } from './SpreadsheetBootstrap.js';
import { DataGridSettingsService } from './DataGridSettingsService.js';
import { DataGridContextMenuSaveContentService } from './DataGrid/DataGridContextMenu/DataGridContextMenuSaveContentService.js';
import { DataGridContextMenuOrderService } from './DataGrid/DataGridContextMenu/DataGridContextMenuOrderService.js';
import { DataGridContextMenuFilterService } from './DataGrid/DataGridContextMenu/DataGridContextMenuFilter/DataGridContextMenuFilterService.js';
import { DataGridContextMenuCellEditingService } from './DataGrid/DataGridContextMenu/DataGridContextMenuCellEditingService.js';
import { DataGridContextMenuGenerateSqlService } from './DataGrid/DataGridContextMenu/DataGridContextMenuGenerateSqlService.js';

export class SpreadsheetServices extends Context.Service<SpreadsheetServices, {
  readonly settings: Effect.Effect<DataGridSettingsService>;
  readonly edit: DataGridContextMenuCellEditingService;
  readonly save: Effect.Effect<DataGridContextMenuSaveContentService>;
  readonly generate: Effect.Effect<DataGridContextMenuGenerateSqlService>;
  readonly order: DataGridContextMenuOrderService;
  readonly filter: Effect.Effect<DataGridContextMenuFilterService>;
  readonly startup: Effect.Effect<SpreadsheetBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-data-spreadsheet-new/SpreadsheetServices') {
  static readonly layer = Layer.effect(
    SpreadsheetServices,
    Effect.gen(function* makeSpreadsheetServices() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      const localization = yield* Localization;
      const dialogs = yield* CommonDialogs;
      const clipboard = yield* AppClipboard;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const notifications = yield* Notifications;
      const viewer = yield* DataViewerAccess;
      const presentations = yield* DataPresentations;
      const sql = yield* SqlGeneratorStartup;
      const generators = yield* SqlGeneratorCatalog;
      const nodes = yield* NavNodeCatalog;
      const exceptions = yield* ExceptionCapture;

      const settings = yield* Effect.cached(Effect.sync(() => new DataGridSettingsService(providers, catalog)));
      const edit = new DataGridContextMenuCellEditingService(actions, localization, menus);
      const order = new DataGridContextMenuOrderService(actions, menus);
      const filter = yield* Effect.cached(Effect.map(clipboard.service, service => new DataGridContextMenuFilterService(dialogs, service, actions, menus, localization)));
      const save = yield* Effect.cached(Effect.gen(function* makeSaveMenu() {
        const notificationService = yield* notifications.service;
        const dataViewer = yield* viewer.service;
        return new DataGridContextMenuSaveContentService(notificationService, dataViewer, actions, menus);
      }));
      const generate = yield* Effect.cached(Effect.gen(function* makeGenerateMenu() {
        const generation = yield* sql.generation;
        const notificationService = yield* notifications.service;
        const resource = yield* generators;
        return new DataGridContextMenuGenerateSqlService(actions, menus, generation, notificationService, resource, localization, nodes);
      }));

      return SpreadsheetServices.of({
        settings, edit, save, generate, order, filter,
        startup: yield* Effect.cached(Effect.gen(function* makeSpreadsheetBootstrap() {
          const preferences = yield* settings;
          const filterMenu = yield* filter;
          const saveMenu = yield* save;
          const generateMenu = yield* generate;
          const exceptionCatcher = yield* exceptions;
          return new SpreadsheetBootstrap(presentations, preferences, order, filterMenu, edit, saveMenu, generateMenu, actions, menus, exceptionCatcher);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-spreadsheet-new',
  effectLayer: SpreadsheetServices.layer.pipe(Layer.provide(Layer.mergeAll(
    settingsServicesLayer, Localization.layer, CommonDialogs.layer, actionsAndMenusLayer, notificationsLayer, AppClipboard.layer.pipe(Layer.provide(notificationsLayer)), dataViewerServicesLayer, DataPresentations.layer, sqlGeneratorLayer, navigationTreeLayer, ExceptionCapture.layer.pipe(Layer.provide(notificationsLayer)),
  ))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(DataGridSettingsService))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SpreadsheetServices).startup), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SpreadsheetServices).locale, App))
      .addSingleton(DataGridContextMenuCellEditingService, factory(app => app.getEffectService(SpreadsheetServices).edit, App))
      .addSingleton(DataGridSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SpreadsheetServices).settings), App))
      .addSingleton(DataGridContextMenuSaveContentService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SpreadsheetServices).save), App))
      .addSingleton(DataGridContextMenuGenerateSqlService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SpreadsheetServices).generate), App))
      .addSingleton(DataGridContextMenuOrderService, factory(app => app.getEffectService(SpreadsheetServices).order, App))
      .addSingleton(DataGridContextMenuFilterService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SpreadsheetServices).filter), App));
  },
});
