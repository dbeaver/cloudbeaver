/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireNavigationTree } from '@cloudbeaver/plugin-navigation-tree/module';
import { acquireResourceDirectory } from '@cloudbeaver/core-resource-manager/module';
import { acquireResourceManager } from '@cloudbeaver/plugin-resource-manager/module';

import {
  Bootstrap,
  type IServiceProvider,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { ResourceManagerResource } from '@cloudbeaver/core-resource-manager';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ActionService, registerActionHandler } from '@cloudbeaver/core-view';
import { acquireNodeDeletionSelectionActions, type INodeDeletionSelectionActions, NodeDeletionService } from '@cloudbeaver/plugin-navigation-tree';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';
import { ResourceFoldersBootstrap } from './NavNodes/ResourceFoldersBootstrap.js';
import { NavTreeRMContextMenuBootstrap } from './NavTreeRMContextMenuBootstrap.js';
import { NavResourceNodeService } from './NavResourceNodeService.js';
import { registerLocale } from './LocaleService.js';

function resolveResourceDeletion(provider: IServiceProvider): INodeDeletionSelectionActions {
  const [registration] = provider.getServices(ApplicationRegistration);

  if (registration) {
    return acquireNodeDeletionSelectionActions(registration, {
      dialogs: provider.getService(CommonDialogService),
      notifications: provider.getService(NotificationService),
      localization: provider.getService(LocalizationService),
      navigation: provider.getService(NavTreeResource),
      projects: provider.getService(ProjectInfoResource),
    });
  }

  const deletion = provider.getService(NodeDeletionService);

  return {
    readIsDeleting: () => deletion.isDeleting,
    deleteSelection: deletion.bindDeleteSelection(),
    registerPreparation: prepare => deletion.registerPreparation(undefined, prepare),
  };
}

function createResourceContextMenu(provider: IServiceProvider): NavTreeRMContextMenuBootstrap {
  return new NavTreeRMContextMenuBootstrap(
    provider.getService(ActionService),
    provider.getService(ProjectInfoResource),
    provider.getService(CommonDialogService),
    provider.getService(NotificationService),
    provider.getService(NavResourceNodeService),
    resolveResourceDeletion(provider),
    provider.getService(ResourceManagerResource),
    provider.getService(ResourceManagerService),
  );
}

import { Context, Effect, Layer } from 'effect';

class ResourceFiles extends Context.Service<ResourceFiles, ResourceManagerResource>()('cloudbeaver/ResourceFiles') {}

class ResourceNodes extends Context.Service<ResourceNodes, NavResourceNodeService>()('cloudbeaver/ResourceNodes') {
  static readonly layer = Layer.effect(
    this,
    Effect.map(ResourceFiles, resource => new NavResourceNodeService(resource)),
  );
}

export function acquireResourceNodes(services?: ApplicationServices): NavResourceNodeService | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
  const directory = acquireResourceDirectory(services);

  if (!registration || !directory) {
    return undefined;
  }

  return Context.get(registration.acquire(ResourceNodes.layer, Context.make(ResourceFiles, directory.resource)), ResourceNodes);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-rm',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tree = acquireNavigationTree(services);
    const directory = acquireResourceDirectory(services);
    const resources = acquireResourceManager(services);

    const node = acquireResourceNodes(services);

    if (registerBootstrapSlot && tree && directory && resources && node) {
      const { registration, nodes, selection, deletionInputs, actions, menus } = tree;
      const { localization, navigation, dialogs, notifications, projects } = deletionInputs;
      const deletion = acquireNodeDeletionSelectionActions(registration, deletionInputs);
      const folders = new ResourceFoldersBootstrap(
        localization,
        navigation,
        notifications,
        resources.userResource,
        nodes.manager,
        directory.resource,
        resources.manager,
        projects,
        dialogs,
        actions,
        menus,
        node,
        selection,
        nodes.projects,
      );

      const menu = new NavTreeRMContextMenuBootstrap(
        actions,
        projects,
        dialogs,
        notifications,
        node,
        deletion,
        directory.resource,
        resources.manager,
      );

      serviceCollection
        .addTransient(NavResourceNodeService, value(node))
        .addTransient(ResourceFoldersBootstrap, value(folders))
        .addTransient(NavTreeRMContextMenuBootstrap, value(menu));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ({
        register: () => {
          registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => folders[Symbol.dispose]()))), Context.empty());
          folders.register(handler => registerActionHandler(registration, handler));
        },
        load: () => folders.load(),
      }));

      registerBootstrapSlot(() => ({
        register: () => menu.register(handler => registerActionHandler(registration, handler)),
        load: () => menu.load(),
      }));

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, ResourceFoldersBootstrap)
        .addSingleton(Bootstrap, createResourceContextMenu);
    }

    serviceCollection.addSingleton(NavResourceNodeService);
  },
});
