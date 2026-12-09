/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { ConnectionInfo } from '@cloudbeaver/core-connections';
import { connectionExecutionContextsLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavigationTreeCache, NavNodeCatalog, NavTreePreferences } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { connectionNavigationNodesLayer } from '@cloudbeaver/plugin-connections/module';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { NavNodeViews, NodeDeletion } from '@cloudbeaver/plugin-navigation-tree';
import { navNodeViewsLayer, nodeDeletionLayer } from '@cloudbeaver/plugin-navigation-tree/module';

import { ObjectViewerTabs, ObjectViewerTabService } from './ObjectViewerTabService.js';
import { ObjectViewerBootstrap } from './ObjectViewerBootstrap.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectPropertiesPage, ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { VirtualFolderViewBootstrap } from './ObjectPropertiesPage/NavNodeView/VirtualFolder/VirtualFolderViewBootstrap.js';
import { NavNodeMetadataViewBootstrap } from './ObjectPropertiesPage/NavNodeView/NavNodeMetadata/NavNodeMetadataViewBootstrap.js';
import { DatabaseObjectPages, DBObjectPageService } from './ObjectPage/DBObjectPageService.js';
import { LocaleService } from './LocaleService.js';

export const objectViewerTabsLayer = ObjectViewerTabs.layer.pipe(
  Layer.provideMerge(DatabaseObjectPages.layer),
  Layer.provide(
    Layer.mergeAll(navNodeManagementLayer, notificationsLayer, navigationTabsLayer, connectionNavigationNodesLayer, connectionExecutionContextsLayer),
  ),
);

export class ObjectViewerFooter extends Context.Service<ObjectViewerFooter, Effect.Effect<ObjectPropertyTableFooterService>>()(
  '@cloudbeaver/plugin-object-viewer/ObjectViewerFooter',
) {
  static readonly layer = Layer.effect(
    ObjectViewerFooter,
    Effect.gen(function* makeObjectViewerFooter() {
      const treeCache = yield* NavigationTreeCache;
      const deletion = yield* NodeDeletion;
      const preferences = yield* NavTreePreferences;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const connections = yield* ConnectionInfo;

      return yield* Effect.cached(
        Effect.gen(function* makeObjectPropertyTableFooterService() {
          const tree = yield* treeCache.resource;
          const nodeDeletion = yield* deletion;
          const settings = yield* preferences.service;
          const connectionInfo = yield* connections.resource;

          return new ObjectPropertyTableFooterService(tree, nodeDeletion, settings, menus, actions, connectionInfo);
        }),
      );
    }),
  );
}

class ObjectViewerStartup extends Context.Service<
  ObjectViewerStartup,
  {
    readonly locale: LocaleService;
    readonly viewer: Effect.Effect<ObjectViewerBootstrap>;
    readonly virtualFolder: Effect.Effect<VirtualFolderViewBootstrap>;
    readonly metadata: Effect.Effect<NavNodeMetadataViewBootstrap>;
  }
>()('@cloudbeaver/plugin-object-viewer/ObjectViewerStartup') {
  static readonly layer = Layer.effect(
    ObjectViewerStartup,
    Effect.gen(function* makeObjectViewerStartup() {
      const localization = yield* Localization;
      const tabs = yield* ObjectViewerTabs;
      const properties = yield* ObjectPropertiesPage;
      const footer = yield* ObjectViewerFooter;
      const nodeViews = yield* NavNodeViews;
      const nodes = yield* NavNodeCatalog;

      return ObjectViewerStartup.of({
        locale: new LocaleService(localization),
        viewer: yield* Effect.cached(
          Effect.gen(function* makeObjectViewerBootstrap() {
            const objectTabs = yield* tabs;
            const propertiesPage = yield* properties;
            const footerMenu = yield* footer;

            return new ObjectViewerBootstrap(objectTabs, propertiesPage, footerMenu);
          }),
        ),
        virtualFolder: yield* Effect.cached(Effect.map(nodeViews, views => new VirtualFolderViewBootstrap(views, nodes))),
        metadata: yield* Effect.cached(Effect.map(nodeViews, views => new NavNodeMetadataViewBootstrap(views, nodes))),
      });
    }),
  );
}

const objectViewerStartupLayer = ObjectViewerStartup.layer.pipe(
  Layer.provideMerge(Layer.merge(ObjectPropertiesPage.layer, ObjectViewerFooter.layer)),
  Layer.provideMerge(objectViewerTabsLayer),
  Layer.provide(
    Layer.mergeAll(
      navNodeManagementLayer,
      connectionExecutionContextsLayer,
      notificationsLayer,
      actionsAndMenusLayer,
      navNodeViewsLayer,
      nodeDeletionLayer,
      Localization.layer,
    ),
  ),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer',
  effectLayer: objectViewerStartupLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ObjectViewerStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerStartup).viewer), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerStartup).virtualFolder), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerStartup).metadata), App))
      .addSingleton(ObjectViewerTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerTabs)), App))
      .addSingleton(ObjectPropertyTableFooterService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerFooter)), App))
      .addSingleton(ObjectPropertiesPageService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectPropertiesPage)), App))
      .addSingleton(DBObjectPageService, factory(app => app.getEffectService(DatabaseObjectPages), App));
  },
});
