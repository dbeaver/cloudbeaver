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
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeManagement } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects, ProjectCatalog } from '@cloudbeaver/core-projects';
import { activeProjectsLayer, projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ApplicationPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ConnectionForms, connectionFormsLayer, ConnectionPluginPreferences, connectionPluginPreferencesLayer } from '@cloudbeaver/plugin-connections/module';

import { ConnectionViewPluginBootstrap } from './ConnectionViewPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionViewService } from './ConnectionViewService.js';
import { ConnectionViewResource } from './ConnectionViewResource.js';

export class ConnectionViews extends Context.Service<ConnectionViews, {
  readonly resource: Effect.Effect<ConnectionViewResource>;
  readonly service: Effect.Effect<ConnectionViewService>;
}>()('@cloudbeaver/plugin-connection-view/ConnectionViews') {
  static readonly layer = Layer.effect(
    ConnectionViews,
    Effect.gen(function* makeConnectionViews() {
      const transport = yield* GraphQLTransport;
      const connectionInfo = yield* ConnectionInfo;
      const activeProjects = yield* ActiveProjects;
      const nodeManagement = yield* NavNodeManagement;
      const scope = yield* Effect.scope;

      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeConnectionViewResource() {
          const connections = yield* connectionInfo.resource;
          const projects = yield* activeProjects.service;
          return new ConnectionViewResource(transport, connections, projects);
        }),
        views => Effect.sync(() => views.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      const service = yield* Effect.cached(Effect.gen(function* makeConnectionViewService() {
        const connections = yield* connectionInfo.resource;
        const navigation = yield* nodeManagement;
        const views = yield* resource;
        return new ConnectionViewService(connections, navigation, views);
      }));

      return ConnectionViews.of({ resource, service });
    }),
  );
}

export const connectionViewsLayer = ConnectionViews.layer.pipe(
  Layer.provide(Layer.mergeAll(GraphQLTransport.layer, connectionInfoLayer, activeProjectsLayer, navNodeManagementLayer)),
);

class ConnectionViewStartup extends Context.Service<ConnectionViewStartup, {
  readonly plugin: Effect.Effect<ConnectionViewPluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-connection-view/ConnectionViewStartup') {
  static readonly layer = Layer.effect(
    ConnectionViewStartup,
    Effect.gen(function* makeConnectionViewStartup() {
      const actions = yield* Actions;
      const menus = yield* Menus;
      const preferences = yield* ConnectionPluginPreferences;
      const permissions = yield* ApplicationPermissions;
      const forms = yield* ConnectionForms;
      const projects = yield* ProjectCatalog;
      const views = yield* ConnectionViews;
      const localization = yield* Localization;

      return ConnectionViewStartup.of({
        plugin: yield* Effect.cached(Effect.gen(function* makeConnectionViewBootstrap() {
          const settings = yield* preferences;
          const form = yield* forms;
          const view = yield* views.service;
          const resource = yield* views.resource;
          return new ConnectionViewPluginBootstrap(actions, menus, settings, permissions.legacy, form, projects, view, resource);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-view',
  effectLayer: ConnectionViewStartup.layer.pipe(
    Layer.provideMerge(connectionViewsLayer),
    Layer.provide(Layer.mergeAll(
      actionsAndMenusLayer, connectionPluginPreferencesLayer, coreRootLayer, connectionFormsLayer, projectCatalogLayer, Localization.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionViewStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionViewStartup).locale, App))
      .addSingleton(ConnectionViewService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionViews).service), App))
      .addSingleton(ConnectionViewResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionViews).resource), App));
  },
});
