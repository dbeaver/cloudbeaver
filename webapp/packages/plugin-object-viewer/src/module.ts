/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';

import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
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
import { NavTreeResource, NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ActionService, MenuService, registerActionHandler } from '@cloudbeaver/core-view';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { acquireNodeDeletionActions, type INodeDeletionActions, NodeDeletionService } from '@cloudbeaver/plugin-navigation-tree';
import { resolveObjectViewerTabService } from './Effect/compatibility/objectViewerTabRegistration.js';
import { ObjectViewerTabService } from './ObjectViewerTabService.js';
import { ObjectViewerBootstrap } from './ObjectViewerBootstrap.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { VirtualFolderViewBootstrap } from './ObjectPropertiesPage/NavNodeView/VirtualFolder/VirtualFolderViewBootstrap.js';
import { NavNodeMetadataViewBootstrap } from './ObjectPropertiesPage/NavNodeView/NavNodeMetadata/NavNodeMetadataViewBootstrap.js';
import { DBObjectPageService } from './ObjectPage/DBObjectPageService.js';
import { registerLocale } from './LocaleService.js';

function resolveFooterDeletion(provider: IServiceProvider, navigation: NavTreeResource): INodeDeletionActions {
  const [registration] = provider.getServices(ApplicationRegistration);

  if (registration) {
    return acquireNodeDeletionActions(registration, {
      dialogs: provider.getService(CommonDialogService),
      notifications: provider.getService(NotificationService),
      localization: provider.getService(LocalizationService),
      navigation,
      projects: provider.getService(ProjectInfoResource),
    });
  }

  const deletion = provider.getService(NodeDeletionService);

  return {
    readIsDeleting: () => deletion.isDeleting,
    deleteNodes: nodes => deletion.delete(nodes),
  };
}

class ObjectViewerInputs extends Context.Service<
  ObjectViewerInputs,
  {
    readonly source: NonNullable<ReturnType<typeof connectionPresentation>>;
    readonly tabs: NavigationTabsService;
  }
>()('cloudbeaver/ObjectViewerInputs') {}

class ObjectViewer extends Context.Service<ObjectViewer>()('cloudbeaver/ObjectViewer', {
  make: Effect.gen(function* acquireObjects() {
    const { source, tabs } = yield* ObjectViewerInputs;
    const { ui, operations, connections, navigation, connectionNodes, tree } = source;
    const { manager } = operations.nodes;
    const pages = new DBObjectPageService((tab, mutate) => tabs.mutateTab(tab, mutate));
    const objects = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new ObjectViewerTabService(
            manager,
            pages,
            ui.notifications,
            tabs,
            connections.connectionResource,
            connectionNodes,
            navigation.navTreeResource,
            connections.contexts,
          ),
      ),
      service => Effect.sync(() => service.retire()),
    );

    const footer = new ObjectPropertyTableFooterService(
      navigation.navTreeResource,
      acquireNodeDeletionActions(ui.registration, tree.deletionInputs),
      navigation.navSettings,
      ui.view.menus,
      ui.view.actions,
      connections.connectionResource,
    );

    const properties = new ObjectPropertiesPageService(manager, ui.notifications, objects, pages);
    const bootstrap = new ObjectViewerBootstrap(objects, properties, footer);

    return {
      objects,
      pages,
      footer,
      properties,
      manager,
      tabs,
      connections,
      operations,
      bootstrap,
      virtual: new VirtualFolderViewBootstrap(tree.nodeView),
      metadata: new NavNodeMetadataViewBootstrap(tree.nodeView),
      startup: { register: () => bootstrap.register(handler => registerActionHandler(ui.registration, handler)), load: () => bootstrap.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireObjectViewer(services?: ApplicationServices): ObjectViewer['Service'] | undefined {
  const source = connectionPresentation(services);
  const tabs = acquireNavigationTabs(services);

  if (!source || !tabs) {
    return undefined;
  }

  return Context.get(source.ui.registration.acquire(ObjectViewer.layer, Context.make(ObjectViewerInputs, { source, tabs })), ObjectViewer);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const viewer = acquireObjectViewer(services);

    if (registerBootstrapSlot && viewer) {
      serviceCollection
        .addTransient(ObjectViewerTabService, value(viewer.objects))
        .addTransient(DBObjectPageService, value(viewer.pages))
        .addTransient(ObjectPropertyTableFooterService, value(viewer.footer))
        .addTransient(ObjectPropertiesPageService, value(viewer.properties))
        .addTransient(ObjectViewerBootstrap, value(viewer.bootstrap))
        .addTransient(VirtualFolderViewBootstrap, value(viewer.virtual))
        .addTransient(NavNodeMetadataViewBootstrap, value(viewer.metadata));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => viewer.startup);
      registerBootstrapSlot(() => viewer.virtual);
      registerBootstrapSlot(() => viewer.metadata);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, ObjectViewerBootstrap)
        .addSingleton(Bootstrap, VirtualFolderViewBootstrap)
        .addSingleton(Bootstrap, NavNodeMetadataViewBootstrap);
    }

    serviceCollection
      .addSingleton(ObjectViewerTabService, resolveObjectViewerTabService)
      .addSingleton(ObjectPropertyTableFooterService, provider => {
        const navigation = provider.getService(NavTreeResource);

        return new ObjectPropertyTableFooterService(
          navigation,
          resolveFooterDeletion(provider, navigation),
          provider.getService(NavTreeSettingsService),
          provider.getService(MenuService),
          provider.getService(ActionService),
          provider.getService(ConnectionInfoResource),
        );
      })
      .addSingleton(ObjectPropertiesPageService)
      .addSingleton(
        DBObjectPageService,
        provider => new DBObjectPageService((tab, mutate) => provider.getService(NavigationTabsService).mutateTab(tab, mutate)),
      );
  },
});
