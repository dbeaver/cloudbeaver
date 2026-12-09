/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ActiveUser } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavigationTreeCache, NavNodeManagement, ProjectNavNodes } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ManagedResources, managedResourcesLayer } from '@cloudbeaver/core-resource-manager/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NodeDeletion } from '@cloudbeaver/plugin-navigation-tree';
import { nodeDeletionLayer, TreeSelection, treeSelectionLayer } from '@cloudbeaver/plugin-navigation-tree/module';
import { ResourceManagerAccess, resourceManagerAccessLayer } from '@cloudbeaver/plugin-resource-manager/module';

import { ResourceFoldersBootstrap } from './NavNodes/ResourceFoldersBootstrap.js';
import { NavTreeRMContextMenuBootstrap } from './NavTreeRMContextMenuBootstrap.js';
import { NavResourceNodeService } from './NavResourceNodeService.js';
import { LocaleService } from './LocaleService.js';

export class ResourceNavigationNodes extends Context.Service<ResourceNavigationNodes, Effect.Effect<NavResourceNodeService>>()(
  '@cloudbeaver/plugin-navigation-tree-rm/ResourceNavigationNodes',
) {
  static readonly layer = Layer.effect(
    ResourceNavigationNodes,
    Effect.gen(function* makeResourceNavigationNodes() {
      const resources = yield* ManagedResources;

      return yield* Effect.cached(Effect.map(resources, resource => new NavResourceNodeService(resource)));
    }),
  );
}

export const resourceNavigationNodesLayer = ResourceNavigationNodes.layer.pipe(Layer.provide(managedResourcesLayer));

class ResourceTreeStartup extends Context.Service<
  ResourceTreeStartup,
  { readonly locale: LocaleService; readonly folders: Effect.Effect<ResourceFoldersBootstrap>; readonly menu: Effect.Effect<NavTreeRMContextMenuBootstrap> }
>()('@cloudbeaver/plugin-navigation-tree-rm/ResourceTreeStartup') {
  static readonly layer = Layer.effect(
    ResourceTreeStartup,
    Effect.gen(function* makeResourceTreeStartup() {
      const localization = yield* Localization;
      const tree = yield* NavigationTreeCache;
      const notifications = yield* Notifications;
      const user = yield* ActiveUser;
      const navigation = yield* NavNodeManagement;
      const resources = yield* ManagedResources;
      const access = yield* ResourceManagerAccess;
      const projects = yield* ProjectCatalog;
      const dialogs = yield* CommonDialogs;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const resourceNavigation = yield* ResourceNavigationNodes;
      const selection = yield* TreeSelection;
      const projectNodes = yield* ProjectNavNodes;
      const deletion = yield* NodeDeletion;
      const scope = yield* Effect.scope;

      return ResourceTreeStartup.of({
        locale: new LocaleService(localization),
        folders: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeResourceFolders() {
              const navTree = yield* tree.resource;
              const notificationService = yield* notifications.service;
              const manager = yield* navigation;
              const resourceManager = yield* resources;
              const resourceNodes = yield* resourceNavigation;
              const treeSelection = yield* selection;

              return new ResourceFoldersBootstrap(localization, navTree, notificationService, user, manager, resourceManager, access, projects, dialogs, actions, menus, resourceNodes, treeSelection, projectNodes);
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        menu: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeResourceTreeMenu() {
              const notificationService = yield* notifications.service;
              const resourceNodes = yield* resourceNavigation;
              const nodeDeletion = yield* deletion;
              const resourceManager = yield* resources;

              return new NavTreeRMContextMenuBootstrap(actions, projects, dialogs, notificationService, resourceNodes, nodeDeletion, resourceManager, access);
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-rm',
  effectLayer: ResourceTreeStartup.layer.pipe(
    Layer.provideMerge(resourceNavigationNodesLayer),
    Layer.provide(Layer.mergeAll(
      Localization.layer,
      navNodeManagementLayer,
      notificationsLayer,
      authenticationLayer,
      managedResourcesLayer,
      resourceManagerAccessLayer,
      projectCatalogLayer,
      CommonDialogs.layer,
      actionsAndMenusLayer,
      treeSelectionLayer,
      nodeDeletionLayer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceTreeStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceTreeStartup).folders), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceTreeStartup).menu), App))
      .addSingleton(NavResourceNodeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceNavigationNodes)), App));
  },
});
