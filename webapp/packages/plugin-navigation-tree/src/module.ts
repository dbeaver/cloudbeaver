/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { acquireConnectionOperations, ConnectionOperations, ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';

import { ConnectionInfoResource, ConnectionsManagerService, NavNodeExtensionsService } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { NavNodeManagerService, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { registerActionHandler, registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { NavNodeViewService } from './NodesManager/NavNodeView/NavNodeViewService.js';
import { NavigationTreeSettingsService } from './NavigationTreeSettingsService.js';
import { NavNodeContextMenuService } from './NodesManager/NavNodeContextMenuService.js';
import { TreeSelectionService } from './NavigationTree/ElementsTree/TreeSelectionService.js';
import { NavigationTreeBootstrap } from './NavigationTree/NavigationTreeBootstrap.js';
import { NavigationTreeService } from './NavigationTree/NavigationTreeService.js';
import { acquireNavigationTreeViewActions } from './NavigationTree/NavigationTreeViewActions.js';
import { ElementsTreeSettingsService } from './NavigationTree/ElementsTree/ElementsTreeTools/NavigationTreeSettings/ElementsTreeSettingsService.js';
import { ElementsTreeToolsMenuService } from './NavigationTree/ElementsTree/ElementsTreeTools/ElementsTreeToolsMenuService.js';
import { ElementsTreeService } from './NavigationTree/ElementsTree/ElementsTreeService.js';
import { TreeToolbarMenuService } from './TreeNew/TreeToolbarMenuService.js';
import { TreeSettingsMenuService } from './TreeNew/TreeSettingsMenuService.js';
import { acquireTreeView, TreeViewService } from './TreeNew/TreeViewService.js';
import { registerLocale } from './LocaleService.js';
import { acquireNodeDeletionActions } from './NodesManager/NodeDeletion/NodeDeletionPresentation.js';
import { NodeDeletionService } from './NodesManager/NodeDeletion/NodeDeletionService.js';

export class NavigationTree extends Context.Service<NavigationTree>()('cloudbeaver/NavigationTree', {
  make: Effect.gen(function* acquireTree() {
    const { registration, view, dialogs, notifications, localization, leftBar } = yield* ProductUI;
    const { settings } = yield* ProductSession;
    const { info, projects } = yield* ProductProjects;
    const { navTreeResource: navigation, navSettings } = yield* ProductNavigation;
    const { connectionResource } = yield* ProductConnections;
    const { nodes, manager, extensions } = yield* ConnectionOperations;
    const { userData, configurationStorage } = yield* ProductAuthentication;
    const { actions, bindings, menus } = view;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new NavigationTreeSettingsService(settings.provider, settings.manager)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    preferences.register();
    const tools = new ElementsTreeToolsMenuService(actions, bindings, userData, menus, configurationStorage);
    const toolbar = new TreeToolbarMenuService(actions, menus, bindings);
    const settingsMenu = new TreeSettingsMenuService(actions, menus);
    const bootstrap = new NavigationTreeBootstrap(preferences, tools, toolbar, settingsMenu, leftBar);
    const contextMenu = new NavNodeContextMenuService(
      nodes.manager,
      notifications,
      dialogs,
      navigation,
      actions,
      menus,
      navSettings,
      connectionResource,
    );

    const deletionInputs = { dialogs, notifications, localization, navigation, projects: info };
    const tree = new NavigationTreeService(
      nodes.manager,
      manager,
      connectionResource,
      extensions,
      navigation,
      acquireNavigationTreeViewActions(registration),
    );

    const selection = new TreeSelectionService(navigation, projects, nodes.projects);
    const deletion = new NodeDeletionService(dialogs, notifications, localization, navigation, info, registration);

    return {
      actions,
      menus,
      elements: new ElementsTreeService(),
      registration,
      notifications,
      dialogs,
      projects,
      nodes,
      connectionResource,
      preferences,
      tools,
      toolbar,
      settingsMenu,
      bootstrap,
      contextMenu,
      tree,
      selection,
      deletion,
      deletionInputs,
      treeView: acquireTreeView(registration),
      nodeView: new NavNodeViewService(notifications),
      treeHook: { register: () => bootstrap.register(binding => registerKeyBindingHandler(registration, binding)), load: () => bootstrap.load() },
      menuHook: {
        register() {
          const { observation } = acquireNodeDeletionActions(registration, deletionInputs);
          contextMenu.register(observation, handler => registerActionHandler(registration, handler));
        },
        load: () => contextMenu.load(),
      },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireNavigationTree(services?: ApplicationServices): NavigationTree['Service'] | undefined {
  const ui = productUI(services);
  const operations = acquireConnectionOperations(services);

  if (!services || !ui || !operations) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ConnectionOperations, operations),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductNavigation, Context.getUnsafe(services, ProductNavigation)),
  );

  return Context.get(ui.registration.acquire(NavigationTree.layer, inputs), NavigationTree);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tree = acquireNavigationTree(services);

    if (registerBootstrapSlot && tree) {
      serviceCollection
        .addTransient(NavNodeViewService, value(tree.nodeView))
        .addTransient(NavigationTreeSettingsService, value(tree.preferences))
        .addTransient(NavNodeContextMenuService, value(tree.contextMenu))
        .addTransient(NodeDeletionService, value(tree.deletion))
        .addTransient(TreeSelectionService, value(tree.selection))
        .addTransient(NavigationTreeBootstrap, value(tree.bootstrap))
        .addTransient(NavigationTreeService, value(tree.tree))
        .addTransient(ElementsTreeToolsMenuService, value(tree.tools))
        .addTransient(TreeToolbarMenuService, value(tree.toolbar))
        .addTransient(TreeSettingsMenuService, value(tree.settingsMenu))
        .addTransient(TreeViewService, value(tree.treeView));

      serviceCollection.addSingleton(ElementsTreeSettingsService).addTransient(ElementsTreeService, value(tree.elements));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => tree.treeHook);
      registerBootstrapSlot(() => tree.menuHook);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(NavigationTreeBootstrap))
        .addSingleton(Bootstrap, proxy(NavNodeContextMenuService));
    }

    serviceCollection
      .addSingleton(NavNodeViewService)
      .addSingleton(NavigationTreeSettingsService, provider => {
        const service = new NavigationTreeSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(NavNodeContextMenuService)
      .addSingleton(NodeDeletionService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return new NodeDeletionService(
          provider.getService(CommonDialogService),
          provider.getService(NotificationService),
          provider.getService(LocalizationService),
          provider.getService(NavTreeResource),
          provider.getService(ProjectInfoResource),
          registration,
        );
      })
      .addSingleton(TreeSelectionService)
      .addSingleton(NavigationTreeBootstrap)
      .addSingleton(NavigationTreeService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return new NavigationTreeService(
          provider.getService(NavNodeManagerService),
          provider.getService(ConnectionsManagerService),
          provider.getService(ConnectionInfoResource),
          provider.getService(NavNodeExtensionsService),
          provider.getService(NavTreeResource),
          registration ? acquireNavigationTreeViewActions(registration) : undefined,
        );
      })
      .addSingleton(ElementsTreeSettingsService)
      .addSingleton(ElementsTreeToolsMenuService)
      .addSingleton(TreeToolbarMenuService)
      .addSingleton(TreeSettingsMenuService)
      .addSingleton(TreeViewService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return registration ? acquireTreeView(registration) : new TreeViewService();
      })
      .addSingleton(ElementsTreeService);
  },
});
