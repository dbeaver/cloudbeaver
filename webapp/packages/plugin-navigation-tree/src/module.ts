/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { UserConfigurationPersistence, UserDataRegistry } from '@cloudbeaver/core-authentication';
import { userConfigurationPersistenceLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { ConnectionInfo } from '@cloudbeaver/core-connections';
import { connectionInfoLayer, connectionManagementLayer, navNodeExtensionsLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavigationTreeCache, NavNodeCatalog, NavNodeManagement, NavTreePreferences, ProjectNavNodes } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects } from '@cloudbeaver/core-projects';
import { activeProjectsLayer, projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppLeftSidebar } from '@cloudbeaver/core-ui';
import { Actions, KeyBindings, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { NavNodeViews, NavNodeViewService } from './NodesManager/NavNodeView/NavNodeViewService.js';
import { NavigationTreeSettingsService } from './NavigationTreeSettingsService.js';
import { NavNodeContextMenuService } from './NodesManager/NavNodeContextMenuService.js';
import { TreeSelectionService } from './NavigationTree/ElementsTree/TreeSelectionService.js';
import { NavigationTreeBootstrap } from './NavigationTree/NavigationTreeBootstrap.js';
import { NavigationTreeService, NavigationTreeView } from './NavigationTree/NavigationTreeService.js';
import { ElementsTreeSettingsService } from './NavigationTree/ElementsTree/ElementsTreeTools/NavigationTreeSettings/ElementsTreeSettingsService.js';
import { ElementsTreeToolsMenuService } from './NavigationTree/ElementsTree/ElementsTreeTools/ElementsTreeToolsMenuService.js';
import { ElementsTreeService } from './NavigationTree/ElementsTree/ElementsTreeService.js';
import { TreeToolbarMenuService } from './TreeNew/TreeToolbarMenuService.js';
import { TreeSettingsMenuService } from './TreeNew/TreeSettingsMenuService.js';
import { TreeViewService } from './TreeNew/TreeViewService.js';
import { LocaleService } from './LocaleService.js';
import { NodeDeletion, NodeDeletionService } from './NodesManager/NodeDeletion/NodeDeletionService.js';

export const navigationTreeViewLayer = NavigationTreeView.layer.pipe(
  Layer.provide(Layer.mergeAll(navNodeManagementLayer, connectionInfoLayer, connectionManagementLayer, navNodeExtensionsLayer)),
);

export const navNodeViewsLayer = NavNodeViews.layer.pipe(Layer.provide(notificationsLayer));

export const nodeDeletionLayer = NodeDeletion.layer.pipe(
  Layer.provide(Layer.mergeAll(CommonDialogs.layer, notificationsLayer, Localization.layer, navNodeManagementLayer, projectCatalogLayer)),
);

export class NavigationTreeSettings extends Context.Service<NavigationTreeSettings, Effect.Effect<NavigationTreeSettingsService>>()(
  '@cloudbeaver/plugin-navigation-tree/NavigationTreeSettings',
) {
  static readonly layer = Layer.effect(
    NavigationTreeSettings,
    Effect.gen(function* makeNavigationTreeSettings() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;

      return yield* Effect.cached(Effect.sync(() => new NavigationTreeSettingsService(providers, catalog)));
    }),
  );
}

export const navigationTreeSettingsLayer = NavigationTreeSettings.layer.pipe(Layer.provide(settingsServicesLayer));

export class TreeSelection extends Context.Service<TreeSelection, Effect.Effect<TreeSelectionService>>()(
  '@cloudbeaver/plugin-navigation-tree/TreeSelection',
) {
  static readonly layer = Layer.effect(
    TreeSelection,
    Effect.gen(function* makeTreeSelection() {
      const nodes = yield* NavNodeCatalog;
      const projects = yield* ActiveProjects;
      const projectNodes = yield* ProjectNavNodes;

      return yield* Effect.cached(Effect.map(projects.service, service => new TreeSelectionService(nodes, service, projectNodes)));
    }),
  );
}

export class ElementsTreeLoads extends Context.Service<ElementsTreeLoads, ElementsTreeService>()('@cloudbeaver/plugin-navigation-tree/ElementsTreeLoads') {
  static readonly layer = Layer.sync(ElementsTreeLoads, () => new ElementsTreeService());
}

export class ElementsTreeSettingsPanel extends Context.Service<ElementsTreeSettingsPanel, ElementsTreeSettingsService>()(
  '@cloudbeaver/plugin-navigation-tree/ElementsTreeSettingsPanel',
) {
  static readonly layer = Layer.sync(ElementsTreeSettingsPanel, () => new ElementsTreeSettingsService());
}

export class TreeRootView extends Context.Service<TreeRootView, TreeViewService>()('@cloudbeaver/plugin-navigation-tree/TreeRootView') {
  static readonly layer = Layer.sync(TreeRootView, () => new TreeViewService());
}

export class NavigationTreeMenus extends Context.Service<
  NavigationTreeMenus,
  {
    readonly tools: Effect.Effect<ElementsTreeToolsMenuService>;
    readonly toolbar: TreeToolbarMenuService;
    readonly settings: TreeSettingsMenuService;
    readonly context: Effect.Effect<NavNodeContextMenuService>;
  }
>()('@cloudbeaver/plugin-navigation-tree/NavigationTreeMenus') {
  static readonly layer = Layer.effect(
    NavigationTreeMenus,
    Effect.gen(function* makeNavigationTreeMenus() {
      const actions = yield* Actions;
      const bindings = yield* KeyBindings;
      const menus = yield* Menus;
      const registry = yield* UserDataRegistry;
      const persistence = yield* UserConfigurationPersistence;
      const navigation = yield* NavNodeManagement;
      const notifications = yield* Notifications;
      const dialogs = yield* CommonDialogs;
      const treeCache = yield* NavigationTreeCache;
      const nodes = yield* NavNodeCatalog;
      const preferences = yield* NavTreePreferences;
      const connections = yield* ConnectionInfo;

      return NavigationTreeMenus.of({
        toolbar: new TreeToolbarMenuService(actions, menus, bindings),
        settings: new TreeSettingsMenuService(actions, menus),
        tools: yield* Effect.cached(
          Effect.gen(function* makeElementsTreeToolsMenu() {
            const userData = yield* registry.service;
            const storage = yield* persistence.storage;

            return new ElementsTreeToolsMenuService(actions, bindings, userData, menus, storage);
          }),
        ),
        context: yield* Effect.cached(
          Effect.gen(function* makeNavNodeContextMenu() {
            const manager = yield* navigation;
            const notificationService = yield* notifications.service;
            const tree = yield* treeCache.resource;
            const settings = yield* preferences.service;
            const connectionInfo = yield* connections.resource;

            return new NavNodeContextMenuService(manager, notificationService, dialogs, tree, actions, menus, nodes, settings, connectionInfo);
          }),
        ),
      });
    }),
  );
}

class NavigationTreeStartup extends Context.Service<
  NavigationTreeStartup,
  { readonly locale: LocaleService; readonly tree: Effect.Effect<NavigationTreeBootstrap> }
>()('@cloudbeaver/plugin-navigation-tree/NavigationTreeStartup') {
  static readonly layer = Layer.effect(
    NavigationTreeStartup,
    Effect.gen(function* makeNavigationTreeStartup() {
      const localization = yield* Localization;
      const settings = yield* NavigationTreeSettings;
      const menus = yield* NavigationTreeMenus;
      const leftSidebar = yield* AppLeftSidebar;

      return NavigationTreeStartup.of({
        locale: new LocaleService(localization),
        tree: yield* Effect.cached(
          Effect.gen(function* makeNavigationTreeBootstrap() {
            const preferences = yield* settings;
            const tools = yield* menus.tools;

            return new NavigationTreeBootstrap(preferences, tools, menus.toolbar, menus.settings, leftSidebar);
          }),
        ),
      });
    }),
  );
}

const navigationTreeStartupLayer = NavigationTreeStartup.layer.pipe(
  Layer.provideMerge(Layer.merge(navigationTreeSettingsLayer, NavigationTreeMenus.layer)),
  Layer.provide(
    Layer.mergeAll(
      AppLeftSidebar.layer,
      CommonDialogs.layer,
      Localization.layer,
      actionsAndMenusLayer,
      connectionInfoLayer,
      navNodeManagementLayer,
      notificationsLayer,
      userConfigurationPersistenceLayer,
      userDataLayer,
    ),
  ),
);

export const treeSelectionLayer = TreeSelection.layer.pipe(Layer.provide(Layer.merge(navNodeManagementLayer, activeProjectsLayer)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree',
  effectLayer: Layer.mergeAll(
    navigationTreeViewLayer,
    navNodeViewsLayer,
    nodeDeletionLayer,
    navigationTreeStartupLayer,
    treeSelectionLayer,
    ElementsTreeLoads.layer,
    ElementsTreeSettingsPanel.layer,
    TreeRootView.layer,
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(NavigationTreeStartup).locale, App))
      .addSingleton(Bootstrap, proxy(NavigationTreeBootstrap))
      .addSingleton(Bootstrap, proxy(NavNodeContextMenuService))
      .addSingleton(Dependency, proxy(NavigationTreeSettingsService))
      .addSingleton(NavNodeViewService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavNodeViews)), App))
      .addSingleton(NavigationTreeSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeSettings)), App))
      .addSingleton(NavNodeContextMenuService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeMenus).context), App))
      .addSingleton(NodeDeletionService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NodeDeletion)), App))
      .addSingleton(TreeSelectionService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TreeSelection)), App))
      .addSingleton(NavigationTreeBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeStartup).tree), App))
      .addSingleton(NavigationTreeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeView)), App))
      .addSingleton(ElementsTreeSettingsService, factory(app => app.getEffectService(ElementsTreeSettingsPanel), App))
      .addSingleton(ElementsTreeToolsMenuService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeMenus).tools), App))
      .addSingleton(TreeToolbarMenuService, factory(app => app.getEffectService(NavigationTreeMenus).toolbar, App))
      .addSingleton(TreeSettingsMenuService, factory(app => app.getEffectService(NavigationTreeMenus).settings, App))
      .addSingleton(TreeViewService, factory(app => app.getEffectService(TreeRootView), App))
      .addSingleton(ElementsTreeService, factory(app => app.getEffectService(ElementsTreeLoads), App));
  },
});
