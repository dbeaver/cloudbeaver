/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { acquireNavigationNodes, NavigationNodes, ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';

import {
  type ApplicationServices,
  type IServiceCollection,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { NavNodeExtensionsService } from './NavTree/NavNodeExtensionsService.js';
import { ConnectionContainers } from './Effect/compatibility/ConnectionContainers.js';
import { ConnectionToolsMenu } from './Effect/compatibility/ConnectionToolsMenu.js';
import { ConnectionNavigatorSettings } from './Effect/compatibility/ConnectionNavigatorSettings.js';
import { ConnectionsSettingsService } from './ConnectionsSettingsService.js';
import { ConnectionStateEventHandler } from './ConnectionStateEventHandler.js';
import { ConnectionsManagerService } from './ConnectionsManagerService.js';
import { registerLocale } from './ConnectionsLocaleService.js';
import { ConnectionInfoCompatibilityBootstrap } from './ConnectionInfoCompatibilityBootstrap.js';
import { ConnectionInfoResource } from './ConnectionInfoResource.js';
import { acquireConnectionLifecycle } from './acquireConnectionLifecycle.js';
import { acquireConnectionRequirementExecutor } from './acquireConnectionRequirement.js';
import { ConnectionInfoExternalNetworkHandlersService } from './ConnectionInfoExternalNetworkHandlersService.js';
import { ConnectionAuthProperties } from './Effect/compatibility/ConnectionAuthProperties.js';
import { ConnectionInfoEventHandler } from './ConnectionInfoEventHandler.js';
import { ConnectionFolderOperations } from './Effect/compatibility/ConnectionFolderOperations.js';
import { ConnectionExecutionContextService } from './ConnectionExecutionContext/ConnectionExecutionContextService.js';
import { ConnectionFolderEventHandler } from './ConnectionFolderEventHandler.js';
import { ConnectionExecutionContexts } from './ConnectionExecutionContext/ConnectionExecutionContexts.js';
import { ConnectionOrigins } from './Effect/compatibility/ConnectionOrigins.js';
import { DriverCatalogBootstrap } from './Effect/compatibility/DriverCatalogBootstrap.js';
import { DriverCatalogAdmissionBootstrap } from './Effect/compatibility/DriverCatalogAdmissionBootstrap.js';

export class ProductConnections extends Context.Service<ProductConnections>()('cloudbeaver/ProductConnections', {
  make: Effect.gen(function* acquireProductConnections() {
    const { sessionEvents, workspaceEvents, objectSettingsEvents, effects, synchronization, tasks } = yield* ProductSession;
    const { auth, userResource } = yield* ProductAuthentication;
    const { info, projectEvents } = yield* ProductProjects;
    const { navTreeResource } = yield* ProductNavigation;
    const datasourceEvents = new ConnectionInfoEventHandler(sessionEvents);
    const connectionFolderEvents = new ConnectionFolderEventHandler(sessionEvents);
    const connectionStateEvents = new ConnectionStateEventHandler(sessionEvents);
    const connectionResource = new ConnectionInfoResource(
      info,
      synchronization,
      workspaceEvents,
      datasourceEvents,
      connectionStateEvents,
      userResource,
      navTreeResource,
      objectSettingsEvents,
      effects,
      projectEvents,
      sessionEvents,
    );

    const catalog = new DriverCatalogBootstrap(effects);
    const catalogAdmission = new DriverCatalogAdmissionBootstrap(effects, catalog, workspaceEvents);
    const connectionInfo = new ConnectionInfoCompatibilityBootstrap(connectionResource);
    yield* Effect.addFinalizer(() => Effect.sync(() => catalogAdmission[Symbol.dispose]()));
    yield* Effect.addFinalizer(() => Effect.sync(() => connectionInfo[Symbol.dispose]()));

    const contexts = new ConnectionExecutionContexts(effects, connectionResource, auth);

    return {
      contexts,
      execution: new ConnectionExecutionContextService(contexts, tasks),
      connectionResource,
      datasourceEvents,
      connectionFolderEvents,
      connectionStateEvents,
      catalog,
      catalogAdmission,
      connectionInfo,
      origins: new ConnectionOrigins(effects, connectionResource),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function bindProductConnections(services: IServiceCollection, source: ProductConnections['Service']): void {
  services
    .addTransient(ConnectionOrigins, value(source.origins))
    .addTransient(ConnectionExecutionContexts, value(source.contexts))
    .addTransient(ConnectionExecutionContextService, value(source.execution))
    .addTransient(DriverCatalogBootstrap, value(source.catalog))
    .addTransient(ConnectionInfoEventHandler, value(source.datasourceEvents))
    .addTransient(ConnectionFolderEventHandler, value(source.connectionFolderEvents))
    .addTransient(ConnectionStateEventHandler, value(source.connectionStateEvents))
    .addTransient(ConnectionInfoResource, value(source.connectionResource));
}

export class ConnectionOperations extends Context.Service<ConnectionOperations>()('cloudbeaver/ConnectionOperations', {
  make: Effect.gen(function* acquireOperations() {
    const { registration, notifications } = yield* ProductUI;
    const { effects, settings } = yield* ProductSession;
    const { connectionResource: info } = yield* ProductConnections;
    const { projects } = yield* ProductProjects;
    const { auth } = yield* ProductAuthentication;
    const nodes = yield* NavigationNodes;
    const containers = new ConnectionContainers(effects);
    const requirements = acquireConnectionRequirementExecutor(registration, effects);
    const lifecycle = acquireConnectionLifecycle(registration, info, notifications, effects);
    const manager = new ConnectionsManagerService(info, containers, notifications, projects, effects, requirements, lifecycle);
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new ConnectionsSettingsService(settings.provider, settings.manager)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    preferences.register();

    return {
      manager,
      tools: new ConnectionToolsMenu(effects),
      containers,
      preferences,
      nodes,
      extensions: new NavNodeExtensionsService(nodes.manager, info),
      navigator: new ConnectionNavigatorSettings(effects),
      external: new ConnectionInfoExternalNetworkHandlersService(),
      properties: new ConnectionAuthProperties(effects),
      folders: new ConnectionFolderOperations(effects, auth),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireConnectionOperations(services?: ApplicationServices): ConnectionOperations['Service'] | undefined {
  const ui = productUI(services);
  const nodes = acquireNavigationNodes(services);

  if (!services || !ui || !nodes) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(NavigationNodes, nodes),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductNavigation, Context.getUnsafe(services, ProductNavigation)),
  );

  return Context.get(ui.registration.acquire(ConnectionOperations.layer, inputs), ConnectionOperations);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-connections',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: Context.Context<never>,
  ) => {
    const connections = services && Context.getOrUndefined(services, ProductConnections);

    if (registerBootstrapSlot && connections) {
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => connections.catalog);
      registerBootstrapSlot(() => connections.catalogAdmission);
      registerBootstrapSlot(() => connections.connectionInfo);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(DriverCatalogBootstrap))
        .addSingleton(Bootstrap, DriverCatalogAdmissionBootstrap)
        .addSingleton(Bootstrap, ConnectionInfoCompatibilityBootstrap);
    }

    const operations = acquireConnectionOperations(services);

    if (operations) {
      serviceCollection
        .addTransient(ConnectionToolsMenu, value(operations.tools))
        .addTransient(NavNodeExtensionsService, value(operations.extensions))
        .addTransient(ConnectionContainers, value(operations.containers))
        .addTransient(ConnectionNavigatorSettings, value(operations.navigator))
        .addTransient(ConnectionsSettingsService, value(operations.preferences))
        .addTransient(ConnectionInfoExternalNetworkHandlersService, value(operations.external))
        .addTransient(ConnectionAuthProperties, value(operations.properties))
        .addTransient(ConnectionFolderOperations, value(operations.folders))
        .addTransient(ConnectionsManagerService, value(operations.manager));
    } else {
      serviceCollection

        .addSingleton(ConnectionToolsMenu)
        .addSingleton(NavNodeExtensionsService)
        .addSingleton(ConnectionContainers)

        .addSingleton(ConnectionNavigatorSettings)
        .addSingleton(ConnectionsSettingsService, provider => {
          const service = new ConnectionsSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

          try {
            service.register();
          } catch (error) {
            service[Symbol.dispose]();
            throw error;
          }

          return service;
        })

        .addSingleton(ConnectionInfoExternalNetworkHandlersService)
        .addSingleton(ConnectionAuthProperties)

        .addSingleton(ConnectionFolderOperations);

      if (registerBootstrapSlot) {
        serviceCollection.addSingleton(ConnectionsManagerService, provider => {
          const info = provider.getService(ConnectionInfoResource);
          const containers = provider.getService(ConnectionContainers);
          const notifications = provider.getService(NotificationService);
          const projects = provider.getService(ProjectsService);
          const effects = provider.getService(EffectCompatibilityBootstrap);
          const [registration] = provider.getServices(ApplicationRegistration);
          const requirements = registration ? acquireConnectionRequirementExecutor(registration, effects) : undefined;

          const lifecycle = registration ? acquireConnectionLifecycle(registration, info, notifications, effects) : undefined;

          return new ConnectionsManagerService(info, containers, notifications, projects, effects, requirements, lifecycle);
        });
      } else {
        serviceCollection.addSingleton(ConnectionsManagerService);
      }
    }

    if (!serviceCollection.getDescriptors(ConnectionInfoResource).length) {
      serviceCollection
        .addSingleton(ConnectionOrigins)
        .addSingleton(ConnectionExecutionContextService)
        .addSingleton(ConnectionExecutionContexts)
        .addSingleton(DriverCatalogBootstrap)
        .addSingleton(ConnectionInfoEventHandler)
        .addSingleton(ConnectionFolderEventHandler)
        .addSingleton(ConnectionStateEventHandler)
        .addSingleton(ConnectionInfoResource);
    }
  },
});
