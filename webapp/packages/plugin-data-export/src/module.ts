/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionInfo } from '@cloudbeaver/core-connections';
import { connectionInfoLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { DataViewerAccess } from '@cloudbeaver/plugin-data-viewer';
import { dataViewerServicesLayer } from '@cloudbeaver/plugin-data-viewer/module';

import { LocaleService } from './LocaleService.js';
import { DefaultExportOutputSettingsResource } from './Dialog/DefaultExportOutputSettingsResource.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { DataTransferProcessorsResource } from './DataTransferProcessorsResource.js';
import { DataExportService } from './DataExportService.js';
import { DataExportProcessService } from './DataExportProcessService.js';
import { DataExportMenuService } from './DataExportMenuService.js';

export class DataExport extends Context.Service<DataExport, {
  readonly defaults: Effect.Effect<DefaultExportOutputSettingsResource>;
  readonly processors: Effect.Effect<DataTransferProcessorsResource>;
  readonly process: Effect.Effect<DataExportProcessService>;
  readonly service: Effect.Effect<DataExportService>;
  readonly menu: Effect.Effect<DataExportMenuService>;
  readonly startup: Effect.Effect<PluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-data-export/DataExport') {
  static readonly layer = Layer.effect(
    DataExport,
    Effect.gen(function* makeDataExport() {
      const graphQL = yield* GraphQLTransport;
      const configuration = yield* ServerConfiguration;
      const notifications = yield* Notifications;
      const dialogs = yield* CommonDialogs;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const localization = yield* Localization;
      const viewer = yield* DataViewerAccess;
      const connections = yield* ConnectionInfo;
      const scope = yield* Effect.scope;

      const process = yield* Effect.cached(Effect.map(notifications.service, service => new DataExportProcessService(graphQL, service)));
      const menu = yield* Effect.cached(Effect.gen(function* makeDataExportMenu() {
        const dataViewer = yield* viewer.service;
        const connectionInfo = yield* connections.resource;
        return new DataExportMenuService(dialogs, actions, menus, localization, dataViewer, connectionInfo);
      }));

      return DataExport.of({
        defaults: yield* Effect.cached(Effect.sync(() => new DefaultExportOutputSettingsResource(graphQL)).pipe(Scope.provide(scope))),
        processors: yield* Effect.cached(Effect.acquireRelease(
          Effect.sync(() => new DataTransferProcessorsResource(graphQL, configuration)),
          resource => Effect.sync(() => resource.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        process,
        service: yield* Effect.cached(Effect.gen(function* makeDataExportService() {
          const notificationService = yield* notifications.service;
          const exportProcess = yield* process;
          return new DataExportService(notificationService, exportProcess);
        })),
        menu,
        startup: yield* Effect.cached(Effect.map(menu, service => new PluginBootstrap(service))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const dataExportLayer = DataExport.layer.pipe(Layer.provide(Layer.mergeAll(
  coreRootLayer, notificationsLayer, CommonDialogs.layer, actionsAndMenusLayer, Localization.layer, dataViewerServicesLayer, connectionInfoLayer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-export',
  effectLayer: dataExportLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(DefaultExportOutputSettingsResource))
      .addSingleton(Dependency, proxy(DataTransferProcessorsResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataExport).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).startup), App))
      .addSingleton(DataExportMenuService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).menu), App))
      .addSingleton(DefaultExportOutputSettingsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).defaults), App))
      .addSingleton(DataTransferProcessorsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).processors), App))
      .addSingleton(DataExportService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).service), App))
      .addSingleton(DataExportProcessService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataExport).process), App));
  },
});
