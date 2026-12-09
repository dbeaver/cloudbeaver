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
import { AsyncTasks, ServerConfiguration, SessionPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { CoreSettingsResolver, SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { LocaleService } from './LocaleService.js';
import { DataImportService } from './DataImportService.js';
import { DataImportProcessorsResource } from './DataImportProcessorsResource.js';
import { DataImportDriverConfigurationResource } from './DataImportDriverConfigurationResource.js';
import { DataImportSettingsService } from './DataImportSettingsService.js';
import { DataImportBootstrap } from './DataImportBootstrap.js';

// force registration after export plugin
import '@cloudbeaver/plugin-data-export';

export class DataImport extends Context.Service<DataImport, {
  readonly settings: Effect.Effect<DataImportSettingsService>;
  readonly processors: Effect.Effect<DataImportProcessorsResource>;
  readonly drivers: Effect.Effect<DataImportDriverConfigurationResource>;
  readonly service: Effect.Effect<DataImportService>;
  readonly startup: Effect.Effect<DataImportBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-data-import/DataImport') {
  static readonly layer = Layer.effect(
    DataImport,
    Effect.gen(function* makeDataImport() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      const resolver = yield* CoreSettingsResolver;
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;
      const connections = yield* ConnectionInfo;
      const notifications = yield* Notifications;
      const tasks = yield* AsyncTasks;
      const permissions = yield* SessionPermissions;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const dialogs = yield* CommonDialogs;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      const settings = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new DataImportSettingsService(providers, catalog, resolver)),
        service => Effect.sync(() => service.releaseListeners()),
      ).pipe(Scope.provide(scope)));
      const processors = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new DataImportProcessorsResource(graphQL, config)),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Scope.provide(scope)));
      const drivers = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(connections.resource, resource => new DataImportDriverConfigurationResource(graphQL, resource)),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Scope.provide(scope)));
      const service = yield* Effect.cached(Effect.gen(function* makeDataImportService() {
        const preferences = yield* settings;
        const notificationService = yield* notifications.service;
        return new DataImportService(preferences, notificationService, graphQL, tasks.legacy, permissions);
      }));

      return DataImport.of({
        settings,
        processors,
        drivers,
        service,
        startup: yield* Effect.cached(Effect.gen(function* makeDataImportBootstrap() {
          const importer = yield* service;
          const connectionInfo = yield* connections.resource;
          return new DataImportBootstrap(menus, actions, dialogs, importer, connectionInfo);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const dataImportLayer = DataImport.layer.pipe(Layer.provide(Layer.mergeAll(
  settingsServicesLayer, coreRootLayer, connectionInfoLayer, notificationsLayer, actionsAndMenusLayer, CommonDialogs.layer, Localization.layer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-import',
  effectLayer: dataImportLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(DataImportProcessorsResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataImport).startup), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataImport).locale, App))
      .addSingleton(DataImportService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataImport).service), App))
      .addSingleton(DataImportProcessorsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataImport).processors), App))
      .addSingleton(DataImportDriverConfigurationResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataImport).drivers), App))
      .addSingleton(DataImportSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataImport).settings), App));
  },
});
