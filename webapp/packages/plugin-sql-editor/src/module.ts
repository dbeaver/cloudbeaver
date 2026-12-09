/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Option } from 'effect';

import { userDataLayer } from '@cloudbeaver/core-authentication/module';
import { ConnectionInfo, EConnectionFeature } from '@cloudbeaver/core-connections';
import {
  connectionDialectsLayer,
  connectionExecutionContextsLayer,
  connectionInfoLayer,
  connectionManagementLayer,
} from '@cloudbeaver/core-connections/module';
import { App, AppRuntime, Bootstrap, Dependency, factory, type IModule, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { dataViewerServicesLayer } from '@cloudbeaver/plugin-data-viewer/module';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { scriptExportsLayer } from '@cloudbeaver/plugin-script-export/module';

import { SqlQueries, SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { SqlScriptErrors, SqlScriptErrorService } from './SqlResultTabs/SqlScriptErrorService.js';
import { SqlResultTabRegistry, SqlResultTabsService } from './SqlResultTabs/SqlResultTabsService.js';
import { SqlQueryResults, SqlQueryResultService } from './SqlResultTabs/SqlQueryResultService.js';
import { OutputMenuBootstrap, SqlOutputMenuStartup } from './SqlResultTabs/OutputLogs/OutputMenuBootstrap.js';
import { OutputLogsService, SqlOutputLogControls } from './SqlResultTabs/OutputLogs/OutputLogsService.js';
import { OutputLogsResource, SqlOutputLogs } from './SqlResultTabs/OutputLogs/OutputLogsResource.js';
import { OutputLogsEventHandler, SqlOutputLogEvents } from './SqlResultTabs/OutputLogs/OutputLogsEventHandler.js';
import { SqlEditorActiveView, SqlEditorView } from './SqlEditorView.js';
import { SqlEditorPreferences, SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlEditorOperations, SqlEditorService } from './SqlEditorService.js';
import { SqlEditorModes, SqlEditorModeService } from './SqlEditorModeService.js';
import { SqlEditorGroupTabsBootstrap, SqlGroupTabsStartup } from './SqlEditorGroupTabsBootstrap.js';
import { SqlDialectInfo, SqlDialectInfoService } from './SqlDialectInfoService.js';
import { SqlDataSources, SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { LocalSqlDataSourceStartup, LocalStorageSqlDataSourceBootstrap } from './SqlDataSource/LocalStorage/LocalStorageSqlDataSourceBootstrap.js';
import { MenuBootstrap, SqlEditorMenuStartup } from './MenuBootstrap.js';
import { SqlEditorLocale } from './LocaleService.js';
import { SqlEditorModel } from './SqlEditorModel/SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModel/SqlEditorModelService.js';
import { SqlEditorModelFactory, SqlEditorModels } from './SqlEditorModel/SqlEditorModels.js';
import { SqlEditorPermissionService } from './SqlEditorPermissionService.js';
import { SqlEditorConnectionLookup, SqlEditorPermissions, SqlEditorScriptSettings } from './SqlEditorPermissions.js';

const connectionLookupLayer = Layer.effect(
  SqlEditorConnectionLookup,
  Effect.map(ConnectionInfo, connections => ({
    isScriptRestricted: key =>
      Effect.map(connections.get(key), connection =>
        connection ? Option.some(connection.features.includes(EConnectionFeature.restrictScriptExecute)) : Option.none(),
      ),
  })),
).pipe(Layer.provide(connectionInfoLayer));

const scriptSettingsLayer = Layer.effect(
  SqlEditorScriptSettings,
  Effect.map(SqlEditorPreferences, preferences => ({
    scriptExecutionEnabled: Effect.map(preferences.service, settings => settings.scriptExecutionEnabled),
  })),
);

const sqlEditorModelFactoryLayer = Layer.effect(
  SqlEditorModelFactory,
  Effect.gen(function* makeSqlEditorModelFactory() {
    const preferences = yield* SqlEditorPreferences;
    const dataSources = yield* SqlDataSources;
    const editor = yield* SqlEditorOperations;
    const notifications = yield* Notifications;

    return SqlEditorModelFactory.of({
      create: () =>
        new SqlEditorModel(
          dataSources,
          Effect.runSync(editor.service),
          Effect.runSync(notifications.service),
          Effect.runSync(preferences.service),
        ),
    });
  }),
);

const sqlEditorPermissionsLayer = SqlEditorPermissions.layer.pipe(Layer.provide(Layer.merge(connectionLookupLayer, scriptSettingsLayer)));

const sqlQueriesLayer = SqlQueries.layer.pipe(
  Layer.provideMerge(Layer.merge(sqlEditorPermissionsLayer, SqlQueryResults.layer)),
  Layer.provide(Layer.mergeAll(coreRootLayer, connectionExecutionContextsLayer, dataViewerServicesLayer)),
);

const sqlEditorOperationsLayer = Layer.merge(SqlEditorOperations.layer, SqlScriptErrors.layer).pipe(
  Layer.provideMerge(sqlQueriesLayer),
  Layer.provide(Layer.mergeAll(coreRootLayer, connectionExecutionContextsLayer, connectionManagementLayer, CommonDialogs.layer)),
);

const sqlEditorSettingsLayer = SqlEditorPreferences.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, settingsServicesLayer)));

const sqlOutputLogsResourceLayer = SqlOutputLogs.layer.pipe(
  Layer.provideMerge(SqlOutputLogEvents.layer),
  Layer.provide(Layer.merge(coreRootLayer, connectionExecutionContextsLayer)),
);

const sqlOutputLogsLayer = SqlOutputLogControls.layer.pipe(
  Layer.provideMerge(sqlOutputLogsResourceLayer),
  Layer.provide(Layer.merge(userDataLayer, SqlDataSources.layer)),
);

export const sqlEditorServicesLayer = Layer.merge(SqlEditorModels.layer.pipe(Layer.provide(sqlEditorModelFactoryLayer)), SqlResultTabRegistry.layer).pipe(
  Layer.provideMerge(sqlEditorOperationsLayer),
  Layer.provideMerge(Layer.mergeAll(sqlEditorSettingsLayer, SqlDataSources.layer, notificationsLayer)),
  Layer.provideMerge(sqlOutputLogsLayer),
  Layer.merge(SqlDialectInfo.layer.pipe(Layer.provide(Layer.merge(connectionDialectsLayer, notificationsLayer)))),
);

const sqlEditorStartupLayer = Layer.mergeAll(SqlGroupTabsStartup.layer, SqlOutputMenuStartup.layer, LocalSqlDataSourceStartup.layer, SqlEditorMenuStartup.layer).pipe(
  Layer.provideMerge(sqlEditorServicesLayer),
  Layer.provide(Layer.mergeAll(actionsAndMenusLayer, appStorageLayer, coreRootLayer, connectionInfoLayer, CommonDialogs.layer, scriptExportsLayer)),
);

export const sqlEditorActiveViewLayer = SqlEditorActiveView.layer.pipe(Layer.provide(navigationTabsLayer));

class SqlEditorAccess extends Context.Service<SqlEditorAccess, {
  readonly models: SqlEditorModelService;
  readonly permissions: SqlEditorPermissionService;
}>()('@cloudbeaver/plugin-sql-editor/SqlEditorAccess') {
  static readonly layer = Layer.effect(
    SqlEditorAccess,
    Effect.gen(function* makeSqlEditorAccess() {
      const runtime = yield* AppRuntime;
      const models = yield* SqlEditorModels;
      const permissions = yield* SqlEditorPermissions;

      return SqlEditorAccess.of({
        models: new SqlEditorModelService(runtime, models),
        permissions: new SqlEditorPermissionService(runtime, permissions),
      });
    }),
  );
}

const sqlEditorModule: IModule = {
  name: '@cloudbeaver/plugin-sql-editor',
  effectLayer: Layer.mergeAll(
    SqlEditorAccess.layer.pipe(Layer.provideMerge(sqlEditorStartupLayer)),
    SqlEditorModes.layer,
    SqlEditorLocale.layer.pipe(Layer.provide(Localization.layer)),
    sqlEditorActiveViewLayer,
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlEditorLocale), App))
      .addSingleton(Bootstrap, proxy(LocalStorageSqlDataSourceBootstrap))
      .addSingleton(Bootstrap, proxy(MenuBootstrap))
      .addSingleton(Bootstrap, proxy(OutputMenuBootstrap))
      .addSingleton(Bootstrap, proxy(SqlEditorGroupTabsBootstrap))
      .addSingleton(Dependency, proxy(SqlEditorSettingsService))
      .addSingleton(Dependency, proxy(OutputLogsResource))
      .addSingleton(SqlQueryService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlQueries).service), App))
      .addSingleton(SqlScriptErrorService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlScriptErrors).service), App))
      .addSingleton(SqlResultTabsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlResultTabRegistry).service), App))
      .addSingleton(SqlQueryResultService, factory(app => app.getEffectService(SqlQueryResults), App))
      .addSingleton(OutputMenuBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlOutputMenuStartup)), App))
      .addSingleton(OutputLogsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlOutputLogControls).service), App))
      .addSingleton(OutputLogsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlOutputLogs).resource), App))
      .addSingleton(OutputLogsEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlOutputLogEvents)), App))
      .addSingleton(SqlEditorView, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorActiveView)), App))
      .addSingleton(SqlEditorSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorPreferences).service), App))
      .addSingleton(SqlEditorService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorOperations).service), App))
      .addSingleton(SqlEditorModeService, factory(app => app.getEffectService(SqlEditorModes), App))
      .addSingleton(SqlEditorGroupTabsBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGroupTabsStartup)), App))
      .addSingleton(SqlDialectInfoService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlDialectInfo).service), App))
      .addSingleton(SqlDataSourceService, factory(app => app.getEffectService(SqlDataSources), App))
      .addSingleton(
        LocalStorageSqlDataSourceBootstrap,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(LocalSqlDataSourceStartup)), App),
      )
      .addSingleton(
        SqlEditorModelService,
        factory(app => app.getEffectService(SqlEditorAccess).models, App),
      )
      .addSingleton(MenuBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorMenuStartup)), App))
      .addSingleton(
        SqlEditorPermissionService,
        factory(app => app.getEffectService(SqlEditorAccess).permissions, App),
      );
  },
};

export default ModuleRegistry.add(sqlEditorModule);
