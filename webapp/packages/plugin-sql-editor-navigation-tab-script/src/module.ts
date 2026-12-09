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
import { NavNodeCatalog, NavNodeManagement } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects, ProjectCatalog } from '@cloudbeaver/core-projects';
import { activeProjectsLayer, projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ManagedResources, managedResourcesLayer } from '@cloudbeaver/core-resource-manager/module';
import { NetworkState } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppStorage } from '@cloudbeaver/core-storage';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';
import { Actions, KeyBindings, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { ResourceNavigationNodes, resourceNavigationNodesLayer } from '@cloudbeaver/plugin-navigation-tree-rm/module';
import { ResourceManagerAccess, resourceManagerAccessLayer } from '@cloudbeaver/plugin-resource-manager/module';
import { ResourceScripts, resourceScriptsLayer } from '@cloudbeaver/plugin-resource-manager-scripts/module';
import { SqlDataSources, SqlEditorActiveView, SqlEditorOperations, SqlEditorPreferences } from '@cloudbeaver/plugin-sql-editor';
import { sqlEditorActiveViewLayer, sqlEditorServicesLayer } from '@cloudbeaver/plugin-sql-editor/module';
import { SqlEditorNavigation, SqlEditorTabs, sqlEditorNavigationLayer } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';

import { ResourceSqlDataSourceBootstrap } from './ResourceSqlDataSourceBootstrap.js';
import { SqlEditorTabResourceService } from './SqlEditorTabResourceService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceEditorSettingsService } from './ResourceEditorSettingsService.js';

export class ResourceEditorPreferences extends Context.Service<ResourceEditorPreferences, Effect.Effect<ResourceEditorSettingsService>>()(
  '@cloudbeaver/plugin-sql-editor-navigation-tab-script/ResourceEditorPreferences',
) {
  static readonly layer = Layer.effect(
    ResourceEditorPreferences,
    Effect.gen(function* makeResourceEditorPreferences() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      return yield* Effect.cached(Effect.sync(() => new ResourceEditorSettingsService(providers, catalog)));
    }),
  );
}

export class SqlResourceTabs extends Context.Service<SqlResourceTabs, Effect.Effect<SqlEditorTabResourceService>>()(
  '@cloudbeaver/plugin-sql-editor-navigation-tab-script/SqlResourceTabs',
) {
  static readonly layer = Layer.effect(
    SqlResourceTabs,
    Effect.gen(function* makeSqlResourceTabs() {
      const tabs = yield* SqlEditorTabs;
      const sources = yield* SqlDataSources;
      return yield* Effect.cached(Effect.map(tabs, service => new SqlEditorTabResourceService(service, sources)));
    }),
  );
}

export const sqlResourceTabsLayer = SqlResourceTabs.layer.pipe(Layer.provide(Layer.merge(sqlEditorNavigationLayer, sqlEditorServicesLayer)));

class ScriptEditorStartup extends Context.Service<
  ScriptEditorStartup,
  { readonly source: Effect.Effect<ResourceSqlDataSourceBootstrap>; readonly plugin: Effect.Effect<PluginBootstrap>; readonly locale: LocaleService }
>()('@cloudbeaver/plugin-sql-editor-navigation-tab-script/ScriptEditorStartup') {
  static readonly layer = Layer.effect(
    ScriptEditorStartup,
    Effect.gen(function* makeScriptEditorStartup() {
      const info = yield* ConnectionInfo;
      const network = yield* NetworkState;
      const dataSources = yield* SqlDataSources;
      const dialogs = yield* CommonDialogs;
      const resourceNavigation = yield* ResourceNavigationNodes;
      const notifications = yield* Notifications;
      const access = yield* ResourceManagerAccess;
      const editorTabs = yield* SqlEditorTabs;
      const tabs = yield* NavigationTabRegistry;
      const resources = yield* ManagedResources;
      const scripts = yield* ResourceScripts;
      const projects = yield* ProjectCatalog;
      const resourceTabs = yield* SqlResourceTabs;
      const editor = yield* SqlEditorOperations;
      const activeProjects = yield* ActiveProjects;
      const storage = yield* AppStorage;
      const navigation = yield* NavNodeManagement;
      const nodes = yield* NavNodeCatalog;
      const sqlNavigation = yield* SqlEditorNavigation;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const preferences = yield* SqlEditorPreferences;
      const bindings = yield* KeyBindings;
      const activeView = yield* SqlEditorActiveView;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      return ScriptEditorStartup.of({
        source: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeResourceSqlDataSourceBootstrap() {
              const connections = yield* info.resource;
              const resourceNodes = yield* resourceNavigation;
              const notificationService = yield* notifications.service;
              const sqlTabs = yield* editorTabs;
              const navigationTabs = yield* tabs;
              const resourceManager = yield* resources;
              const resourceScripts = yield* scripts;
              const editorResourceTabs = yield* resourceTabs;
              const sqlEditor = yield* editor.service;
              const projectsService = yield* activeProjects.service;
              const storageService = yield* storage.service;

              return new ResourceSqlDataSourceBootstrap(
                connections, network, dataSources, dialogs, resourceNodes, notificationService, access, sqlTabs, navigationTabs, resourceManager, resourceScripts, projects, editorResourceTabs, sqlEditor, projectsService, storageService,
              );
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        plugin: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeScriptEditorBootstrap() {
              const manager = yield* navigation;
              const navigationTabs = yield* tabs;
              const notificationService = yield* notifications.service;
              const editorNavigation = yield* sqlNavigation;
              const projectsService = yield* activeProjects.service;
              const editorResourceTabs = yield* resourceTabs;
              const settings = yield* preferences.service;
              const resourceManager = yield* resources;
              const resourceScripts = yield* scripts;
              const view = yield* activeView;

              return new PluginBootstrap(
                manager, nodes, navigationTabs, notificationService, editorNavigation, access, projectsService, projects, editorResourceTabs, dialogs, actions, menus, dataSources, settings, resourceManager, resourceScripts, bindings, view,
              );
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab-script',
  effectLayer: ScriptEditorStartup.layer.pipe(
    Layer.provideMerge(sqlResourceTabsLayer),
    Layer.provideMerge(ResourceEditorPreferences.layer.pipe(Layer.provide(settingsServicesLayer))),
    Layer.provide(Layer.mergeAll(
      connectionInfoLayer, coreRootLayer, sqlEditorServicesLayer, CommonDialogs.layer, resourceNavigationNodesLayer, notificationsLayer, resourceManagerAccessLayer, sqlEditorNavigationLayer, navigationTabsLayer, managedResourcesLayer, resourceScriptsLayer, projectCatalogLayer, activeProjectsLayer, appStorageLayer, navNodeManagementLayer, actionsAndMenusLayer, sqlEditorActiveViewLayer, Localization.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ResourceEditorSettingsService))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ScriptEditorStartup).source), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ScriptEditorStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ScriptEditorStartup).locale, App))
      .addSingleton(ResourceEditorSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceEditorPreferences)), App))
      .addSingleton(SqlEditorTabResourceService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlResourceTabs)), App));
  },
});
