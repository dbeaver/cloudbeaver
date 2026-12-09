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
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog, NavNodeManagement } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavNodeViews } from '@cloudbeaver/plugin-navigation-tree';
import { navNodeViewsLayer } from '@cloudbeaver/plugin-navigation-tree/module';
import { SqlEditorNavigation, sqlEditorNavigationLayer } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';
import { SqlGeneratorCatalog, sqlGeneratorCatalogLayer } from '@cloudbeaver/plugin-sql-generator/module';

import { ExtendedDDLResource } from './ExtendedDDLViewer/ExtendedDDLResource.js';
import { DdlViewerBootstrap } from './DdlViewerBootstrap.js';
import { DDLViewerFooterService } from './DdlViewer/DDLViewerFooterService.js';
import { LocaleService } from './LocaleService.js';

class DdlViewerStartup extends Context.Service<DdlViewerStartup, {
  readonly viewer: Effect.Effect<DdlViewerBootstrap>;
  readonly locale: LocaleService;
  readonly footer: Effect.Effect<DDLViewerFooterService>;
  readonly extended: Effect.Effect<ExtendedDDLResource>;
}>()('@cloudbeaver/plugin-ddl-viewer/DdlViewerStartup') {
  static readonly layer = Layer.effect(
    DdlViewerStartup,
    Effect.gen(function* makeDdlViewerStartup() {
      const nodes = yield* NavNodeCatalog;
      const navigation = yield* NavNodeManagement;
      const views = yield* NavNodeViews;
      const connections = yield* ConnectionInfo;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const sqlNavigation = yield* SqlEditorNavigation;
      const generators = yield* SqlGeneratorCatalog;
      const graphQL = yield* GraphQLTransport;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      const footer = yield* Effect.cached(Effect.gen(function* makeDdlViewerFooter() {
        const manager = yield* navigation;
        const editor = yield* sqlNavigation;
        const connectionInfo = yield* connections.resource;
        const generatorCatalog = yield* generators;
        return new DDLViewerFooterService(manager, actions, menus, editor, connectionInfo, nodes, generatorCatalog);
      }));

      return DdlViewerStartup.of({
        viewer: yield* Effect.cached(Effect.gen(function* makeDdlViewer() {
          const nodeViews = yield* views;
          const viewerFooter = yield* footer;
          return new DdlViewerBootstrap(nodeViews, nodes, viewerFooter);
        })),
        locale: new LocaleService(localization),
        footer,
        extended: yield* Effect.cached(Effect.acquireRelease(
          Effect.sync(() => new ExtendedDDLResource(graphQL, nodes)),
          resource => Effect.sync(resource.releaseListeners),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ddl-viewer',
  effectLayer: DdlViewerStartup.layer.pipe(Layer.provide(Layer.mergeAll(
    navNodeManagementLayer, navNodeViewsLayer, connectionInfoLayer, actionsAndMenusLayer, sqlEditorNavigationLayer, sqlGeneratorCatalogLayer, GraphQLTransport.layer, Localization.layer,
  ))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DdlViewerStartup).viewer), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DdlViewerStartup).locale, App))
      .addSingleton(Dependency, proxy(ExtendedDDLResource))
      .addSingleton(DDLViewerFooterService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DdlViewerStartup).footer), App))
      .addSingleton(ExtendedDDLResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DdlViewerStartup).extended), App));
  },
});
