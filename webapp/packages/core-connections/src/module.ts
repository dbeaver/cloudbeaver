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
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer, navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects, type ProjectsService } from '@cloudbeaver/core-projects';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { ServerConfiguration, SessionData } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { ThemeRuntime } from '@cloudbeaver/core-theming';
import { themeLayer } from '@cloudbeaver/core-theming/module';

import { NavNodeExtensions, NavNodeExtensionsService } from './NavTree/NavNodeExtensionsService.js';
import { DatabaseDrivers, DBDriverResource } from './DBDriverResource.js';
import { DatabaseAuthModelsResource } from './DatabaseAuthModelsResource.js';
import { ConnectionContainers, ContainerResource } from './ContainerResource.js';
import { ConnectionToolsResource } from './ConnectionToolsResource.js';
import { ConnectionPreferences, ConnectionsSettingsService } from './ConnectionsSettingsService.js';
import { ConnectionStateEventHandler, ConnectionStateEvents } from './ConnectionStateEventHandler.js';
import { ConnectionManagement, ConnectionsManagerService } from './ConnectionsManagerService.js';
import { ConnectionsLocale } from './ConnectionsLocaleService.js';
import { ConnectionPublicSecretsResource } from './ConnectionPublicSecretsResource.js';
import { ConnectionInfo, ConnectionInfoResource } from './ConnectionInfoResource.js';
import { ConnectionInfoProviderPropertiesResource } from './ConnectionInfoProviderPropertiesResource.js';
import { ConnectionInfoPropertiesResource } from './ConnectionInfoPropertiesResource.js';
import { ConnectionInfoOriginResource } from './ConnectionInfoOriginResource.js';
import { ConnectionInfoOriginDetailsResource } from './ConnectionInfoOriginDetailsResource.js';
import { ConnectionInfoNetworkHandlersResource } from './ConnectionInfoNetworkHandlersResource.js';
import { ConnectionInfoExternalNetworkHandlersService, ExternalNetworkHandlers } from './ConnectionInfoExternalNetworkHandlersService.js';
import { ConnectionInfoAuthPropertiesResource } from './ConnectionInfoAuthPropertiesResource.js';
import { ConnectionInfoEventHandler, ConnectionInfoEvents } from './ConnectionInfoEventHandler.js';
import { ConnectionInfoCustomOptionsResource } from './ConnectionInfoCustomOptionsResource.js';
import { ConnectionFolderResource } from './ConnectionFolderResource.js';
import { ConnectionExecutionContexts, ConnectionExecutionContextService } from './ConnectionExecutionContext/ConnectionExecutionContextService.js';
import { ConnectionFolderEventHandler, ConnectionFolderEvents } from './ConnectionFolderEventHandler.js';
import { ConnectionExecutionContextResource, ExecutionContextCache } from './ConnectionExecutionContext/ConnectionExecutionContextResource.js';
import { ConnectionDialectResource, ConnectionDialects } from './ConnectionDialectResource.js';
import { DBDriverExpertSettingsResource } from './DBDriverExpertSettingsResource.js';
import { ConnectionTypeService } from './ConnectionType/ConnectionTypeService.js';
import { ConnectionTypeResource } from './ConnectionType/ConnectionTypeResource.js';

export const connectionInfoLayer = ConnectionInfo.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(ConnectionInfoEvents.layer, ConnectionStateEvents.layer, DatabaseDrivers.layer)),
  Layer.provide(Layer.mergeAll(coreRootLayer, authenticationLayer, activeProjectsLayer, navigationTreeLayer)),
);

export const connectionExecutionContextsLayer = ConnectionExecutionContexts.layer.pipe(
  Layer.provideMerge(ExecutionContextCache.layer),
  Layer.provideMerge(connectionInfoLayer),
  Layer.provide(Layer.merge(coreRootLayer, authenticationLayer)),
);

export const connectionManagementLayer = ConnectionManagement.layer.pipe(
  Layer.provideMerge(ConnectionContainers.layer),
  Layer.provide(Layer.mergeAll(connectionInfoLayer, coreRootLayer, authenticationLayer, navigationTreeLayer, activeProjectsLayer, notificationsLayer)),
);

export const connectionDialectsLayer = ConnectionDialects.layer.pipe(
  Layer.provide(Layer.mergeAll(coreRootLayer, activeProjectsLayer, connectionInfoLayer)),
);

export const connectionFolderEventsLayer = ConnectionFolderEvents.layer.pipe(Layer.provide(coreRootLayer));

export const navNodeExtensionsLayer = NavNodeExtensions.layer.pipe(Layer.provide(Layer.merge(navNodeManagementLayer, connectionInfoLayer)));

export class ConnectionDetails extends Context.Service<
  ConnectionDetails,
  {
    readonly authProperties: Effect.Effect<ConnectionInfoAuthPropertiesResource>;
    readonly customOptions: Effect.Effect<ConnectionInfoCustomOptionsResource>;
    readonly networkHandlers: Effect.Effect<ConnectionInfoNetworkHandlersResource>;
    readonly origin: Effect.Effect<ConnectionInfoOriginResource>;
    readonly originDetails: Effect.Effect<ConnectionInfoOriginDetailsResource>;
    readonly properties: Effect.Effect<ConnectionInfoPropertiesResource>;
    readonly providerProperties: Effect.Effect<ConnectionInfoProviderPropertiesResource>;
    readonly publicSecrets: Effect.Effect<ConnectionPublicSecretsResource>;
    readonly tools: Effect.Effect<ConnectionToolsResource>;
  }
>()('@cloudbeaver/core-connections/ConnectionDetails') {
  static readonly layer = Layer.effect(
    ConnectionDetails,
    Effect.gen(function* makeConnectionDetails() {
      const activeProjects = yield* ActiveProjects;
      const graphQL = yield* GraphQLTransport;
      const connectionInfo = yield* ConnectionInfo;
      const scope = yield* Effect.scope;

      function scoped<A extends { releaseListeners(): void }>(acquire: Effect.Effect<A>) {
        return Effect.cached(Effect.acquireRelease(acquire, resource => Effect.sync(() => resource.releaseListeners())).pipe(Scope.provide(scope)));
      }

      function lazyResource<T extends { releaseListeners(): void }>(Resource: new (projects: ProjectsService, graphQL: GraphQLService, connections: ConnectionInfoResource) => T) {
        return scoped(
          Effect.gen(function* makeResource() {
            const projects = yield* activeProjects.service;
            const connections = yield* connectionInfo.resource;

            return new Resource(projects, graphQL, connections);
          }),
        );
      }

      return ConnectionDetails.of({
        authProperties: yield* lazyResource(ConnectionInfoAuthPropertiesResource),
        customOptions: yield* lazyResource(ConnectionInfoCustomOptionsResource),
        networkHandlers: yield* lazyResource(ConnectionInfoNetworkHandlersResource),
        origin: yield* lazyResource(ConnectionInfoOriginResource),
        originDetails: yield* lazyResource(ConnectionInfoOriginDetailsResource),
        properties: yield* lazyResource(ConnectionInfoPropertiesResource),
        providerProperties: yield* lazyResource(ConnectionInfoProviderPropertiesResource),
        publicSecrets: yield* scoped(Effect.map(connectionInfo.resource, connections => new ConnectionPublicSecretsResource(graphQL, connections))),
        tools: yield* scoped(Effect.map(connectionInfo.resource, connections => new ConnectionToolsResource(graphQL, connections))),
      });
    }),
  );
}

export const connectionDetailsLayer = ConnectionDetails.layer.pipe(
  Layer.provide(Layer.mergeAll(activeProjectsLayer, GraphQLTransport.layer, connectionInfoLayer)),
);

export class ConnectionCatalogs extends Context.Service<
  ConnectionCatalogs,
  {
    readonly authModels: Effect.Effect<DatabaseAuthModelsResource>;
    readonly driverExpertSettings: Effect.Effect<DBDriverExpertSettingsResource>;
    readonly folders: Effect.Effect<ConnectionFolderResource>;
    readonly types: Effect.Effect<ConnectionTypeResource>;
  }
>()('@cloudbeaver/core-connections/ConnectionCatalogs') {
  static readonly layer = Layer.effect(
    ConnectionCatalogs,
    Effect.gen(function* makeConnectionCatalogs() {
      const graphQL = yield* GraphQLTransport;
      const configuration = yield* ServerConfiguration;
      const session = yield* SessionData;
      const drivers = yield* DatabaseDrivers;
      const nodes = yield* NavNodeCatalog;
      const authentication = yield* AppAuthentication;
      const connections = yield* ConnectionInfo;
      const scope = yield* Effect.scope;

      function scoped<A extends { releaseListeners(): void }>(acquire: Effect.Effect<A>) {
        return Effect.cached(Effect.acquireRelease(acquire, resource => Effect.sync(() => resource.releaseListeners())).pipe(Scope.provide(scope)));
      }

      return ConnectionCatalogs.of({
        authModels: yield* scoped(Effect.sync(() => new DatabaseAuthModelsResource(graphQL, configuration))),
        driverExpertSettings: yield* scoped(Effect.map(drivers.resource, resource => new DBDriverExpertSettingsResource(graphQL, resource, session))),
        folders: yield* scoped(Effect.sync(() => new ConnectionFolderResource(graphQL, nodes, session, authentication))),
        types: yield* scoped(Effect.map(connections.resource, resource => new ConnectionTypeResource(graphQL, resource, configuration))),
      });
    }),
  );
}

export class ConnectionTypeColors extends Context.Service<ConnectionTypeColors, Effect.Effect<ConnectionTypeService>>()(
  '@cloudbeaver/core-connections/ConnectionTypeColors',
) {
  static readonly layer = Layer.effect(
    ConnectionTypeColors,
    Effect.gen(function* makeConnectionTypeColors() {
      const catalogs = yield* ConnectionCatalogs;
      const connections = yield* ConnectionInfo;
      const theme = yield* ThemeRuntime;

      return yield* Effect.cached(
        Effect.gen(function* makeConnectionTypeService() {
          const types = yield* catalogs.types;
          const connectionInfo = yield* connections.resource;
          const themeService = yield* theme.service;

          return new ConnectionTypeService(types, connectionInfo, themeService);
        }),
      );
    }),
  );
}

export const connectionCatalogsLayer = ConnectionTypeColors.layer.pipe(
  Layer.provideMerge(ConnectionCatalogs.layer),
  Layer.provide(Layer.mergeAll(coreRootLayer, connectionInfoLayer, authenticationLayer, navigationTreeLayer, themeLayer)),
);

export const connectionPreferencesLayer = ConnectionPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-connections',
  effectLayer: Layer.mergeAll(
    connectionExecutionContextsLayer,
    connectionManagementLayer,
    connectionDialectsLayer,
    connectionFolderEventsLayer,
    navNodeExtensionsLayer,
    connectionDetailsLayer,
    connectionCatalogsLayer,
    connectionPreferencesLayer,
    ExternalNetworkHandlers.layer,
    ConnectionsLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionsLocale), App))
      .addSingleton(Dependency, proxy(ConnectionsSettingsService))
      .addSingleton(Dependency, proxy(ConnectionDialectResource))
      .addSingleton(Dependency, proxy(DBDriverResource))
      .addSingleton(Dependency, proxy(DatabaseAuthModelsResource))
      .addSingleton(Dependency, proxy(ContainerResource))
      .addSingleton(Dependency, proxy(ConnectionToolsResource))
      .addSingleton(Dependency, proxy(ConnectionPublicSecretsResource))
      .addSingleton(Dependency, proxy(ConnectionInfoResource))
      .addSingleton(Dependency, proxy(ConnectionInfoProviderPropertiesResource))
      .addSingleton(Dependency, proxy(ConnectionInfoPropertiesResource))
      .addSingleton(Dependency, proxy(ConnectionInfoOriginResource))
      .addSingleton(Dependency, proxy(ConnectionInfoOriginDetailsResource))
      .addSingleton(Dependency, proxy(ConnectionInfoNetworkHandlersResource))
      .addSingleton(Dependency, proxy(ConnectionInfoAuthPropertiesResource))
      .addSingleton(Dependency, proxy(ConnectionInfoCustomOptionsResource))
      .addSingleton(Dependency, proxy(ConnectionFolderResource))
      .addSingleton(Dependency, proxy(ConnectionExecutionContextResource))
      .addSingleton(Dependency, proxy(DBDriverExpertSettingsResource))
      .addSingleton(Dependency, proxy(ConnectionTypeResource))
      .addSingleton(ConnectionDialectResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDialects).resource), App))
      .addSingleton(NavNodeExtensionsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavNodeExtensions)), App))
      .addSingleton(DBDriverResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DatabaseDrivers).resource), App))
      .addSingleton(
        DBDriverExpertSettingsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionCatalogs).driverExpertSettings), App),
      )
      .addSingleton(DatabaseAuthModelsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionCatalogs).authModels), App))
      .addSingleton(ContainerResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionContainers).resource), App))
      .addSingleton(ConnectionToolsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).tools), App))
      .addSingleton(ConnectionsSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferences)), App))
      .addSingleton(ConnectionStateEventHandler, factory(app => app.getEffectService(ConnectionStateEvents), App))
      .addSingleton(
        ConnectionsManagerService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionManagement).service), App),
      )
      .addSingleton(
        ConnectionPublicSecretsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).publicSecrets), App),
      )
      .addSingleton(ConnectionInfoResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionInfo).resource), App))
      .addSingleton(
        ConnectionInfoProviderPropertiesResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).providerProperties), App),
      )
      .addSingleton(
        ConnectionInfoPropertiesResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).properties), App),
      )
      .addSingleton(ConnectionInfoOriginResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).origin), App))
      .addSingleton(
        ConnectionInfoOriginDetailsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).originDetails), App),
      )
      .addSingleton(
        ConnectionInfoNetworkHandlersResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).networkHandlers), App),
      )
      .addSingleton(ConnectionInfoExternalNetworkHandlersService, factory(app => app.getEffectService(ExternalNetworkHandlers), App))
      .addSingleton(
        ConnectionInfoAuthPropertiesResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).authProperties), App),
      )
      .addSingleton(ConnectionInfoEventHandler, factory(app => app.getEffectService(ConnectionInfoEvents), App))
      .addSingleton(
        ConnectionInfoCustomOptionsResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionDetails).customOptions), App),
      )
      .addSingleton(ConnectionFolderResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionCatalogs).folders), App))
      .addSingleton(
        ConnectionExecutionContextService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionExecutionContexts).service), App),
      )
      .addSingleton(ConnectionFolderEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionFolderEvents)), App))
      .addSingleton(
        ConnectionExecutionContextResource,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ExecutionContextCache).resource), App),
      )
      .addSingleton(ConnectionTypeResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionCatalogs).types), App))
      .addSingleton(ConnectionTypeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionTypeColors)), App));
  },
});
