/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionContainers, ConnectionExecutionContexts, ConnectionInfo, ConnectionManagement, ExecutionContextCache } from '@cloudbeaver/core-connections';
import { connectionExecutionContextsLayer, connectionInfoLayer, connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer } from '@cloudbeaver/core-navigation-tree/module';
import { SessionActions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { AppNavigation } from '@cloudbeaver/core-ui';
import { appNavigationLayer } from '@cloudbeaver/core-ui/module';
import { Actions, ActiveViews, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { SqlDataSources, SqlEditorModels, SqlEditorOperations, SqlEditorPreferences, SqlQueries, SqlResultTabRegistry } from '@cloudbeaver/plugin-sql-editor';
import { sqlEditorServicesLayer } from '@cloudbeaver/plugin-sql-editor/module';

import { SqlEditorTabService } from './SqlEditorTabService.js';
import { SqlEditorNavigatorService } from './SqlEditorNavigatorService.js';
import { SqlEditorBootstrap } from './SqlEditorBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class SqlEditorTabs extends Context.Service<SqlEditorTabs, Effect.Effect<SqlEditorTabService>>()('@cloudbeaver/plugin-sql-editor-navigation-tab/SqlEditorTabs') {
  static readonly layer = Layer.effect(
    SqlEditorTabs,
    Effect.gen(function* makeSqlEditorTabs() {
      const tabs = yield* NavigationTabRegistry;
      const notifications = yield* Notifications;
      const editor = yield* SqlEditorOperations;
      const results = yield* SqlResultTabRegistry;
      const execution = yield* ConnectionExecutionContexts;
      const cache = yield* ExecutionContextCache;
      const info = yield* ConnectionInfo;
      const nodes = yield* NavNodeCatalog;
      const sources = yield* SqlDataSources;
      const management = yield* ConnectionManagement;
      const containers = yield* ConnectionContainers;
      const dialogs = yield* CommonDialogs;
      const models = yield* SqlEditorModels;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.gen(function* makeSqlEditorTabService() {
            const navigationTabs = yield* tabs;
            const notificationService = yield* notifications.service;
            const sqlEditor = yield* editor.service;
            const resultTabs = yield* results.service;
            const executionContexts = yield* execution.service;
            const contextCache = yield* cache.resource;
            const connections = yield* info.resource;
            const manager = yield* management.service;
            const containerCache = yield* containers.resource;

            return new SqlEditorTabService(
              navigationTabs, notificationService, sqlEditor, resultTabs, executionContexts, contextCache, connections, nodes, sources, manager, containerCache, dialogs, editorId => Effect.runPromise(models.destroy(editorId)),
            );
          }),
          service => Effect.sync(() => service.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export class SqlEditorNavigation extends Context.Service<SqlEditorNavigation, Effect.Effect<SqlEditorNavigatorService>>()(
  '@cloudbeaver/plugin-sql-editor-navigation-tab/SqlEditorNavigation',
) {
  static readonly layer = Layer.effect(
    SqlEditorNavigation,
    Effect.gen(function* makeSqlEditorNavigation() {
      const tabs = yield* NavigationTabRegistry;
      const notifications = yield* Notifications;
      const editorTabs = yield* SqlEditorTabs;
      const results = yield* SqlResultTabRegistry;
      const info = yield* ConnectionInfo;
      const navigation = yield* AppNavigation;
      const sources = yield* SqlDataSources;
      const queries = yield* SqlQueries;

      return yield* Effect.cached(
        Effect.gen(function* makeSqlEditorNavigatorService() {
          const navigationTabs = yield* tabs;
          const notificationService = yield* notifications.service;
          const sqlEditorTabs = yield* editorTabs;
          const resultTabs = yield* results.service;
          const connections = yield* info.resource;
          const appNavigation = yield* navigation.service;
          const sqlQueries = yield* queries.service;

          return new SqlEditorNavigatorService(navigationTabs, notificationService, sqlEditorTabs, resultTabs, connections, appNavigation, sources, sqlQueries);
        }),
      );
    }),
  );
}

export const sqlEditorNavigationLayer = SqlEditorNavigation.layer.pipe(
  Layer.provideMerge(SqlEditorTabs.layer),
  Layer.provide(Layer.mergeAll(
    navigationTabsLayer, notificationsLayer, sqlEditorServicesLayer, connectionExecutionContextsLayer, connectionInfoLayer, connectionManagementLayer, navigationTreeLayer, CommonDialogs.layer, appNavigationLayer,
  )),
);

class SqlEditorTabStartup extends Context.Service<
  SqlEditorTabStartup,
  { readonly locale: LocaleService; readonly editor: Effect.Effect<SqlEditorBootstrap> }
>()('@cloudbeaver/plugin-sql-editor-navigation-tab/SqlEditorTabStartup') {
  static readonly layer = Layer.effect(
    SqlEditorTabStartup,
    Effect.gen(function* makeSqlEditorTabStartup() {
      const localization = yield* Localization;
      const navigation = yield* SqlEditorNavigation;
      const tabs = yield* NavigationTabRegistry;
      const views = yield* ActiveViews;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const session = yield* SessionActions;
      const dialogs = yield* CommonDialogs;
      const sqlTabs = yield* SqlEditorTabs;
      const sources = yield* SqlDataSources;
      const info = yield* ConnectionInfo;
      const editor = yield* SqlEditorOperations;
      const preferences = yield* SqlEditorPreferences;
      const scope = yield* Effect.scope;

      return SqlEditorTabStartup.of({
        locale: new LocaleService(localization),
        editor: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeSqlEditorBootstrap() {
              const navigator = yield* navigation;
              const navigationTabs = yield* tabs;
              const sessionActions = yield* session;
              const editorTabs = yield* sqlTabs;
              const connections = yield* info.resource;
              const editorOperations = yield* editor.service;
              const settings = yield* preferences.service;

              return new SqlEditorBootstrap(
                navigator, navigationTabs, views, actions, menus, sessionActions, dialogs, editorTabs, sources, connections, editorOperations, localization, settings,
              );
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab',
  effectLayer: SqlEditorTabStartup.layer.pipe(
    Layer.provideMerge(sqlEditorNavigationLayer),
    Layer.provide(Layer.mergeAll(
      Localization.layer, navigationTabsLayer, ActiveViews.layer, actionsAndMenusLayer, coreRootLayer, CommonDialogs.layer, sqlEditorServicesLayer, connectionInfoLayer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlEditorTabStartup).locale, App))
      .addSingleton(Bootstrap, proxy(SqlEditorBootstrap))
      .addSingleton(Bootstrap, proxy(SqlEditorTabService))
      .addSingleton(SqlEditorTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorTabs)), App))
      .addSingleton(SqlEditorBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorTabStartup).editor), App))
      .addSingleton(SqlEditorNavigatorService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorNavigation)), App));
  },
});
