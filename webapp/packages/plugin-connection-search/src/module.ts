/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionInfo, ConnectionManagement } from '@cloudbeaver/core-connections';
import { connectionInfoLayer, connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ApplicationPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ConnectionFormState } from '@cloudbeaver/plugin-connections';
import { ConnectionForms, connectionFormsLayer } from '@cloudbeaver/plugin-connections/module';

import { ConnectionSearchService } from './Search/ConnectionSearchService.js';
import { SearchConnectionPluginBootstrap } from './SearchConnectionPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionSearchSettingsService } from './ConnectionSearchSettingsService.js';

class ConnectionSearch extends Context.Service<ConnectionSearch, {
  readonly settings: Effect.Effect<ConnectionSearchSettingsService>;
  readonly service: Effect.Effect<ConnectionSearchService>;
  readonly startup: Effect.Effect<SearchConnectionPluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-connection-search/ConnectionSearch') {
  static readonly layer = Layer.effect(
    ConnectionSearch,
    Effect.gen(function* makeConnectionSearch() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      const notifications = yield* Notifications;
      const info = yield* ConnectionInfo;
      const options = yield* AppOptionsPanel;
      const forms = yield* ConnectionForms;
      const legacy = yield* LegacyServices;
      const dialogs = yield* CommonDialogs;
      const management = yield* ConnectionManagement;
      const permissions = yield* ApplicationPermissions;
      const projects = yield* ProjectCatalog;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      const settings = yield* Effect.cached(Effect.sync(() => new ConnectionSearchSettingsService(providers, catalog)));
      const service = yield* Effect.cached(
        Effect.acquireRelease(
          Effect.gen(function* makeConnectionSearchService() {
            const notificationService = yield* notifications.service;
            const connections = yield* info.resource;
            const optionsPanel = yield* options.service;
            const form = yield* forms;
            const manager = yield* management.service;
            return new ConnectionSearchService(
              notificationService, connections, optionsPanel, config => new ConnectionFormState(legacy.getService(IServiceProvider), form, config), dialogs, manager,
            );
          }),
          search => Effect.promise(() => search.release()),
        ).pipe(Scope.provide(scope)),
      );

      return ConnectionSearch.of({
        settings,
        service,
        startup: yield* Effect.cached(Effect.gen(function* makeSearchBootstrap() {
          const search = yield* service;
          const manager = yield* management.service;
          const preferences = yield* settings;
          return new SearchConnectionPluginBootstrap(permissions.legacy, projects, search, manager, menus, actions, preferences);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-search',
  effectLayer: ConnectionSearch.layer.pipe(Layer.provide(Layer.mergeAll(
    settingsServicesLayer, notificationsLayer, connectionInfoLayer, optionsPanelLayer, connectionFormsLayer, CommonDialogs.layer, connectionManagementLayer, coreRootLayer, projectCatalogLayer, actionsAndMenusLayer, Localization.layer,
  ))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ConnectionSearchSettingsService))
      .addSingleton(ConnectionSearchSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionSearch).settings), App))
      .addSingleton(ConnectionSearchService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionSearch).service), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionSearch).startup), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionSearch).locale, App));
  },
});
