/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AppAuthentication } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { ConnectionContainers, ConnectionInfo, ConnectionManagement, ConnectionPreferences, DatabaseDrivers } from '@cloudbeaver/core-connections';
import { connectionInfoLayer, connectionManagementLayer, connectionPreferencesLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ActiveProjects } from '@cloudbeaver/core-projects';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionSchemaManagerService } from './ConnectionSchemaManager/ConnectionSchemaManagerService.js';
import { ConnectionSchemaManagerBootstrap } from './ConnectionSchemaManager/ConnectionSchemaManagerBootstrap.js';

export class ConnectionSchemaSelection extends Context.Service<ConnectionSchemaSelection, Effect.Effect<ConnectionSchemaManagerService>>()(
  '@cloudbeaver/plugin-datasource-context-switch/ConnectionSchemaSelection',
) {
  static readonly layer = Layer.effect(
    ConnectionSchemaSelection,
    Effect.gen(function* makeConnectionSchemaSelection() {
      const tabs = yield* NavigationTabRegistry;
      const info = yield* ConnectionInfo;
      const management = yield* ConnectionManagement;
      const drivers = yield* DatabaseDrivers;
      const notifications = yield* Notifications;

      return yield* Effect.cached(Effect.gen(function* makeConnectionSchemaManager() {
        const navigationTabs = yield* tabs;
        const connections = yield* info.resource;
        const manager = yield* management.service;
        const driverCatalog = yield* drivers.resource;
        const notificationService = yield* notifications.service;

        return new ConnectionSchemaManagerService(navigationTabs, connections, manager, driverCatalog, notificationService);
      }));
    }),
  );
}

export const connectionSchemaSelectionLayer = ConnectionSchemaSelection.layer.pipe(
  Layer.provide(Layer.mergeAll(navigationTabsLayer, connectionInfoLayer, connectionManagementLayer, notificationsLayer)),
);

class DatasourceContextStartup extends Context.Service<DatasourceContextStartup, {
  readonly selector: Effect.Effect<ConnectionSchemaManagerBootstrap>;
  readonly plugin: PluginBootstrap;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-datasource-context-switch/DatasourceContextStartup') {
  static readonly layer = Layer.effect(
    DatasourceContextStartup,
    Effect.gen(function* makeDatasourceContextStartup() {
      const info = yield* ConnectionInfo;
      const selection = yield* ConnectionSchemaSelection;
      const management = yield* ConnectionManagement;
      const options = yield* AppOptionsPanel;
      const auth = yield* AppAuthentication;
      const containers = yield* ConnectionContainers;
      const menus = yield* Menus;
      const preferences = yield* ConnectionPreferences;
      const localization = yield* Localization;
      const projects = yield* ActiveProjects;
      const scope = yield* Effect.scope;

      return DatasourceContextStartup.of({
        selector: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeConnectionSchemaBootstrap() {
              const connections = yield* info.resource;
              const schemaSelection = yield* selection;
              const manager = yield* management.service;
              const optionsPanel = yield* options.service;
              const containerCatalog = yield* containers.resource;
              const settings = yield* preferences;
              const projectsService = yield* projects.service;

              return new ConnectionSchemaManagerBootstrap(
                connections, schemaSelection, manager, optionsPanel, auth, containerCatalog, menus, settings, localization, projectsService,
              );
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        plugin: new PluginBootstrap(),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-context-switch',
  effectLayer: DatasourceContextStartup.layer.pipe(
    Layer.provideMerge(connectionSchemaSelectionLayer),
    Layer.provide(Layer.mergeAll(
      connectionInfoLayer, connectionManagementLayer, optionsPanelLayer, authenticationLayer, actionsAndMenusLayer, connectionPreferencesLayer, Localization.layer, activeProjectsLayer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ConnectionSchemaManagerBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DatasourceContextStartup).plugin, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DatasourceContextStartup).locale, App))
      .addSingleton(ConnectionSchemaManagerBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DatasourceContextStartup).selector), App))
      .addSingleton(ConnectionSchemaManagerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionSchemaSelection)), App));
  },
});
