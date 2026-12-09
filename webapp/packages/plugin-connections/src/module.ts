/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ServerConfigurationFeatureGroups } from '@cloudbeaver/core-administration';
import { ActiveUser, AuthProviderRegistry } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { ConnectionInfo, ConnectionManagement, ConnectionPreferences, DatabaseDrivers, ExternalNetworkHandlers } from '@cloudbeaver/core-connections';
import {
  ConnectionCatalogs,
  ConnectionDetails,
  connectionCatalogsLayer,
  connectionDetailsLayer,
  connectionFolderEventsLayer,
  connectionInfoLayer,
  connectionManagementLayer,
  connectionPreferencesLayer,
} from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavigationTreeCache, NavNodeCatalog, NavNodeManagement, ProjectNavNodes } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { AuthenticationInteraction, authenticationInteractionLayer } from '@cloudbeaver/plugin-authentication/module';
import { NavigationTreeView, NodeDeletion } from '@cloudbeaver/plugin-navigation-tree';
import { navigationTreeViewLayer, nodeDeletionLayer, TreeSelection, treeSelectionLayer } from '@cloudbeaver/plugin-navigation-tree/module';
import { NetworkHandlers } from '@cloudbeaver/plugin-network-handlers';
import { networkHandlersLayer } from '@cloudbeaver/plugin-network-handlers/module';

import { PluginConnectionsSettingsService } from './PluginConnectionsSettingsService.js';
import { PublicConnectionFormService } from './PublicConnectionForm/PublicConnectionFormService.js';
import { ConnectionsExplorerBootstrap } from './NavNodes/ConnectionsExplorerBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ConnectionNavigationNodes, ConnectionNavNodeService } from './NavNodes/ConnectionNavNodeService.js';
import { ConnectionFoldersBootstrap } from './NavNodes/ConnectionFoldersBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionMenuBootstrap } from './ContextMenu/ConnectionMenuBootstrap.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { ConnectionFormService } from './ConnectionForm/ConnectionFormService.js';
import { ConnectionFormState } from './ConnectionForm/ConnectionFormState.js';
import { ConnectionAuthService } from './ConnectionAuthService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';

export const connectionNavigationNodesLayer = ConnectionNavigationNodes.layer.pipe(
  Layer.provide(Layer.mergeAll(connectionInfoLayer, connectionManagementLayer, connectionFolderEventsLayer, navNodeManagementLayer, navigationTreeViewLayer)),
);

export class ConnectionForms extends Context.Service<ConnectionForms, Effect.Effect<ConnectionFormService>>()('@cloudbeaver/plugin-connections/ConnectionForms') {
  static readonly layer = Layer.effect(ConnectionForms, Effect.gen(function* makeConnectionForms() {
    const localization = yield* Localization;
    const notifications = yield* Notifications;

    return yield* Effect.cached(Effect.map(notifications.service, service => new ConnectionFormService(localization, service)));
  }));
}

export const connectionFormsLayer = ConnectionForms.layer.pipe(Layer.provide(Layer.merge(Localization.layer, notificationsLayer)));

export class ConnectionPluginPreferences extends Context.Service<ConnectionPluginPreferences, Effect.Effect<PluginConnectionsSettingsService>>()(
  '@cloudbeaver/plugin-connections/ConnectionPluginPreferences',
) {
  static readonly layer = Layer.effect(ConnectionPluginPreferences, Effect.gen(function* makeConnectionPluginPreferences() {
    const providers = yield* SettingsProviders;
    const catalog = yield* SettingsCatalog;

    return yield* Effect.cached(Effect.sync(() => new PluginConnectionsSettingsService(providers, catalog)));
  }));
}

export const connectionPluginPreferencesLayer = ConnectionPluginPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

class ConnectionFormTabs extends Context.Service<ConnectionFormTabs, {
  readonly driverProperties: Effect.Effect<ConnectionDriverPropertiesTabService>;
  readonly options: Effect.Effect<ConnectionOptionsTabService>;
  readonly details: Effect.Effect<ConnectionDetailsTabService>;
  readonly advanced: Effect.Effect<AdvancedSettingsTabService>;
  readonly initialization: Effect.Effect<InitializationSettingsTabService>;
  readonly origin: Effect.Effect<ConnectionOriginInfoTabService>;
}>()('@cloudbeaver/plugin-connections/ConnectionFormTabs') {
  static readonly layer = Layer.effect(ConnectionFormTabs, Effect.gen(function* makeConnectionFormTabs() {
    const forms = yield* ConnectionForms;
    const drivers = yield* DatabaseDrivers;
    const details = yield* ConnectionDetails;

    return ConnectionFormTabs.of({
      driverProperties: yield* Effect.cached(Effect.map(forms, form => new ConnectionDriverPropertiesTabService(form))),
      options: yield* Effect.cached(Effect.map(forms, form => new ConnectionOptionsTabService(form))),
      details: yield* Effect.cached(Effect.map(forms, form => new ConnectionDetailsTabService(form))),
      advanced: yield* Effect.cached(Effect.gen(function* makeAdvancedSettingsTab() {
        const form = yield* forms;
        const resource = yield* drivers.resource;
        return new AdvancedSettingsTabService(form, resource);
      })),
      initialization: yield* Effect.cached(Effect.map(forms, form => new InitializationSettingsTabService(form))),
      origin: yield* Effect.cached(Effect.gen(function* makeOriginInfoTab() {
        const form = yield* forms;
        const resource = yield* details.origin;
        return new ConnectionOriginInfoTabService(form, resource);
      })),
    });
  }));
}

export class ConnectionAuthentication extends Context.Service<ConnectionAuthentication, Effect.Effect<ConnectionAuthService>>()(
  '@cloudbeaver/plugin-connections/ConnectionAuthentication',
) {
  static readonly layer = Layer.effect(ConnectionAuthentication, Effect.gen(function* makeConnectionAuthentication() {
    const info = yield* ConnectionInfo;
    const details = yield* ConnectionDetails;
    const externalHandlers = yield* ExternalNetworkHandlers;
    const dialogs = yield* CommonDialogs;
    const providers = yield* AuthProviderRegistry;
    const user = yield* ActiveUser;
    const management = yield* ConnectionManagement;
    const interaction = yield* AuthenticationInteraction;
    const networkHandlers = yield* NetworkHandlers;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(Effect.acquireRelease(
      Effect.gen(function* makeConnectionAuthService() {
        const connections = yield* info.resource;
        const connectionHandlers = yield* details.networkHandlers;
        const authProperties = yield* details.authProperties;
        const manager = yield* management.service;
        const authentication = yield* interaction;
        const handlers = yield* networkHandlers;

        return new ConnectionAuthService(connections, connectionHandlers, authProperties, externalHandlers, dialogs, providers, user, manager, authentication, handlers);
      }),
      service => Effect.sync(() => service.releaseListeners()),
    ).pipe(Scope.provide(scope)));
  }));
}

export class PublicConnectionForms extends Context.Service<PublicConnectionForms, Effect.Effect<PublicConnectionFormService>>()(
  '@cloudbeaver/plugin-connections/PublicConnectionForms',
) {
  static readonly layer = Layer.effect(PublicConnectionForms, Effect.gen(function* makePublicConnectionForms() {
    const dialogs = yield* CommonDialogs;
    const notifications = yield* Notifications;
    const options = yield* AppOptionsPanel;
    const forms = yield* ConnectionForms;
    const info = yield* ConnectionInfo;
    const management = yield* ConnectionManagement;
    const user = yield* ActiveUser;
    const interaction = yield* AuthenticationInteraction;
    const legacy = yield* LegacyServices;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(Effect.acquireRelease(
      Effect.gen(function* makePublicConnectionFormService() {
        const notificationService = yield* notifications.service;
        const optionsPanel = yield* options.service;
        const form = yield* forms;
        const connections = yield* info.resource;
        const manager = yield* management.service;
        const authentication = yield* interaction;

        return new PublicConnectionFormService(
          dialogs,
          notificationService,
          optionsPanel,
          // Existing form parts resolve dependencies from the form's data context.
          config => new ConnectionFormState(legacy.getService(IServiceProvider), form, config),
          connections,
          manager,
          user,
          authentication,
        );
      }),
      service => Effect.sync(() => service.releaseListeners()),
    ).pipe(Scope.provide(scope)));
  }));
}

class ConnectionStartup extends Context.Service<ConnectionStartup, {
  readonly locale: LocaleService;
  readonly plugin: Effect.Effect<PluginBootstrap>;
  readonly explorer: ConnectionsExplorerBootstrap;
  readonly folders: Effect.Effect<ConnectionFoldersBootstrap>;
  readonly menu: Effect.Effect<ConnectionMenuBootstrap>;
}>()('@cloudbeaver/plugin-connections/ConnectionStartup') {
  static readonly layer = Layer.effect(ConnectionStartup, Effect.gen(function* makeConnectionStartup() {
    const localization = yield* Localization;
    const features = yield* ServerConfigurationFeatureGroups;
    const catalogs = yield* ConnectionCatalogs;
    const menus = yield* Menus;
    const actions = yield* Actions;
    const user = yield* ActiveUser;
    const tree = yield* NavigationTreeCache;
    const info = yield* ConnectionInfo;
    const navigation = yield* NavNodeManagement;
    const dialogs = yield* CommonDialogs;
    const notifications = yield* Notifications;
    const nodes = yield* NavNodeCatalog;
    const projects = yield* ProjectCatalog;
    const projectNodes = yield* ProjectNavNodes;
    const view = yield* NavigationTreeView;
    const selection = yield* TreeSelection;
    const deletion = yield* NodeDeletion;
    const drivers = yield* DatabaseDrivers;
    const details = yield* ConnectionDetails;
    const management = yield* ConnectionManagement;
    const publicForms = yield* PublicConnectionForms;
    const preferences = yield* ConnectionPreferences;
    const config = yield* ServerConfiguration;
    const scope = yield* Effect.scope;

    return ConnectionStartup.of({
      locale: new LocaleService(localization),
      plugin: yield* Effect.cached(Effect.gen(function* makePluginBootstrap() {
        // Preserve the existing bootstrap's connection-type cache initialization.
        yield* catalogs.types;
        return new PluginBootstrap(features);
      })),
      explorer: new ConnectionsExplorerBootstrap(menus),
      folders: yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeConnectionFolders() {
          const navTree = yield* tree.resource;
          const connections = yield* info.resource;
          const manager = yield* navigation;
          const folders = yield* catalogs.folders;
          const notificationService = yield* notifications.service;
          const treeView = yield* view;
          const treeSelection = yield* selection;
          const nodeDeletion = yield* deletion;

          return new ConnectionFoldersBootstrap(localization, user, navTree, actions, menus, connections, manager, folders, dialogs, notificationService, nodes, projects, projectNodes, treeView, treeSelection, nodeDeletion);
        }),
        bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
      ).pipe(Scope.provide(scope))),
      menu: yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeConnectionMenu() {
          const notificationService = yield* notifications.service;
          const connections = yield* info.resource;
          const dbDrivers = yield* drivers.resource;
          const authProperties = yield* details.authProperties;
          const manager = yield* management.service;
          const publicForm = yield* publicForms;
          const settings = yield* preferences;
          const nodeDeletion = yield* deletion;
          const navTree = yield* tree.resource;

          return new ConnectionMenuBootstrap(notificationService, connections, dbDrivers, authProperties, manager, actions, menus, publicForm, settings, config, localization, dialogs, nodeDeletion, navTree);
        }),
        bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
      ).pipe(Scope.provide(scope))),
    });
  }));
}

const connectionsLayer = ConnectionStartup.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(ConnectionFormTabs.layer, PublicConnectionForms.layer, ConnectionAuthentication.layer)),
  Layer.provideMerge(connectionFormsLayer),
  Layer.provide(Layer.mergeAll(
    ServerConfigurationFeatureGroups.layer,
    authenticationLayer,
    CommonDialogs.layer,
    notificationsLayer,
    Localization.layer,
    navNodeManagementLayer,
    projectCatalogLayer,
    coreRootLayer,
    optionsPanelLayer,
    actionsAndMenusLayer,
    authenticationInteractionLayer,
    navigationTreeViewLayer,
    nodeDeletionLayer,
    treeSelectionLayer,
    networkHandlersLayer,
    connectionCatalogsLayer,
    connectionInfoLayer,
    connectionDetailsLayer,
    connectionManagementLayer,
    connectionPreferencesLayer,
    ExternalNetworkHandlers.layer,
  )),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections',
  effectLayer: Layer.mergeAll(connectionNavigationNodesLayer, connectionsLayer, connectionPluginPreferencesLayer),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ConnectionDriverPropertiesTabService))
      .addSingleton(Bootstrap, proxy(ConnectionFoldersBootstrap))
      .addSingleton(Bootstrap, proxy(ConnectionMenuBootstrap))
      .addSingleton(Bootstrap, proxy(ConnectionOptionsTabService))
      .addSingleton(Bootstrap, proxy(ConnectionDetailsTabService))
      .addSingleton(Bootstrap, proxy(AdvancedSettingsTabService))
      .addSingleton(Bootstrap, proxy(InitializationSettingsTabService))
      .addSingleton(Bootstrap, proxy(ConnectionOriginInfoTabService))
      .addSingleton(Bootstrap, proxy(ConnectionsExplorerBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionStartup).plugin), App))
      .addSingleton(Dependency, proxy(ConnectionAuthService))
      .addSingleton(Dependency, proxy(PluginConnectionsSettingsService))
      .addSingleton(Dependency, proxy(ConnectionNavNodeService))
      .addSingleton(ConnectionAuthService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionAuthentication)), App))
      .addSingleton(PluginConnectionsSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPluginPreferences)), App))
      .addSingleton(PublicConnectionFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(PublicConnectionForms)), App))
      .addSingleton(ConnectionsExplorerBootstrap, factory(app => app.getEffectService(ConnectionStartup).explorer, App))
      .addSingleton(ConnectionNavNodeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionNavigationNodes)), App))
      .addSingleton(ConnectionFoldersBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionStartup).folders), App))
      .addSingleton(ConnectionMenuBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionStartup).menu), App))
      .addSingleton(ConnectionOriginInfoTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).origin), App))
      .addSingleton(ConnectionOptionsTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).options), App))
      .addSingleton(ConnectionDetailsTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).details), App))
      .addSingleton(AdvancedSettingsTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).advanced), App))
      .addSingleton(InitializationSettingsTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).initialization), App))
      .addSingleton(ConnectionDriverPropertiesTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFormTabs).driverProperties), App))
      .addSingleton(ConnectionFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionForms)), App));
  },
});
