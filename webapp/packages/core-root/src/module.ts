/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Effect, Layer } from 'effect';

import { ClientActivity } from '@cloudbeaver/core-client-activity';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy, type IModule } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { GraphQLTransport, ServerEndpoints } from '@cloudbeaver/core-sdk';
import { CoreSettingsResolver, SettingsCatalog } from '@cloudbeaver/core-settings';
import { ServerSettingsOverrides, ServerSettingsService } from './Settings/ServerSettingsService.js';
import { WorkspaceConfigEventHandler, WorkspaceConfigurationEvents } from './WorkspaceConfigEventHandler.js';
import { WindowEventsService, WindowFocusEvents } from './WindowEventsService.js';
import { ServerSettingsData, ServerSettingsResource } from './Settings/ServerSettingsResource.js';
import { SettingsTransformation, SettingsTransformationService } from './Settings/SettingsTransformationService.js';
import { ServerSettingsCatalog, ServerSettingsManagerService } from './Settings/ServerSettingsManagerService.js';
import { SessionResource, SessionStateResource } from './SessionResource.js';
import { SessionPermissions, SessionPermissionsResource } from './SessionPermissionsResource.js';
import { SessionExpiration, SessionExpireService } from './SessionExpireService.js';
import { SessionEventSource, SessionEvents } from './SessionEventSource.js';
import { SessionExpirationEvents, SessionExpireEventService } from './SessionExpireEventService.js';
import { SessionData, SessionDataResource } from './SessionDataResource.js';
import { SessionActivityPing, SessionActivityService } from './SessionActivityService.js';
import { SessionActions, SessionActionService } from './SessionActionService.js';
import { ServerQuotaResource, ServerResourceQuotasResource } from './ServerResourceQuotasResource.js';
import { ServerNode, ServerNodeService } from './ServerNodeService.js';
import { ServerLicense, ServerLicenseStatusResource } from './ServerLicenseStatusResource.js';
import { ServerConfigResource, ServerConfiguration, serverConfigurationSynchronizationLayer } from './ServerConfigResource.js';
import { RootBootstrap, RootSettingsBootstrap } from './RootBootstrap.js';
import { ServerConfigurationEvents } from './ServerConfigEventHandler.js';
import { QuotasService, ServerQuotaAccess, serverQuotasLayer } from './QuotasService.js';
import { ProductInfoResource, ServerProductInfo } from './ProductInfoResource.js';
import { ApplicationPermissions, PermissionsService } from './PermissionsService.js';
import { NetworkState, NetworkStateService } from './NetworkStateService.js';
import { PasswordPolicyResource, ServerPasswordPolicy } from './PasswordPolicyResource.js';
import { ApplicationFeatures, FeaturesResource } from './FeaturesResource.js';
import { DefaultNavigatorSettingsResource, NavigatorDefaults } from './DefaultNavigatorSettingsResource.js';
import { DataSynchronization, DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import { AsyncTaskInfoService, AsyncTasks } from './AsyncTask/AsyncTaskInfoService.js';
import { AsyncTaskEvents, AsyncTaskInfoEventHandler } from './AsyncTask/AsyncTaskInfoEventHandler.js';
import { ServerDefaultSettingsService, ServerSettingsDefaults } from './Settings/ServerDefaultSettingsService.js';
import { ObjectSettingsEventHandler, ObjectSettingsEvents } from './ObjectSettingsEventHandler.js';

const sessionActivityPingLayer = Layer.effect(
  SessionActivityPing,
  Effect.map(SessionStateResource, session => ({
    ping: Effect.sync(() => session.pingSession()).pipe(Effect.catchCause(cause => Effect.logError('Failed to ping the session', cause))),
  })),
);

const sessionEventsLayer = SessionEvents.layer.pipe(
  Layer.provideMerge(SessionExpiration.layer),
  Layer.provide(Layer.merge(GraphQLTransport.layer, ServerEndpoints.layer)),
);

const configurationLayer = serverConfigurationSynchronizationLayer.pipe(
  Layer.provideMerge(
    Layer.mergeAll(serverQuotasLayer, DataSynchronization.layer, ServerConfigurationEvents.layer.pipe(Layer.provideMerge(sessionEventsLayer))),
  ),
);

const sessionStateLayer = SessionStateResource.layer.pipe(Layer.provideMerge(Layer.mergeAll(configurationLayer, GraphQLTransport.layer, Localization.layer)));

const permissionsLayer = Layer.merge(ApplicationPermissions.layer, ApplicationFeatures.layer).pipe(
  Layer.provideMerge(Layer.merge(ServerLicense.layer, SessionPermissions.layer.pipe(Layer.provideMerge(SessionData.layer)))),
);

const rootServicesLayer = Layer.merge(
  permissionsLayer,
  SessionActivityService.layer.pipe(Layer.provide(Layer.merge(ClientActivity.layer, sessionActivityPingLayer))),
).pipe(Layer.provideMerge(sessionStateLayer));

const serverSettingsLayer = Layer.merge(ServerSettingsDefaults.layer, ServerSettingsCatalog.layer).pipe(
  Layer.provideMerge(Layer.merge(ServerSettingsData.layer, SettingsTransformation.layer)),
  Layer.merge(ServerSettingsOverrides.layer),
);

const rootSettingsLayer = RootSettingsBootstrap.layer.pipe(
  Layer.provideMerge(serverSettingsLayer),
  Layer.provide(Layer.merge(CoreSettingsResolver.layer, SettingsCatalog.layer)),
);

const rootTopicsLayer = Layer.mergeAll(
  WorkspaceConfigurationEvents.layer,
  ObjectSettingsEvents.layer,
  AsyncTasks.layer.pipe(Layer.provideMerge(AsyncTaskEvents.layer)),
);

const rootResourceLayer = Layer.mergeAll(NavigatorDefaults.layer, ServerPasswordPolicy.layer, ServerProductInfo.layer);

const rootLifecycleLayer = Layer.mergeAll(
  NetworkState.layer,
  WindowFocusEvents.layer,
  ServerNode.layer,
  SessionExpirationEvents.layer,
  SessionActions.layer,
);

export const coreRootLayer = Layer.mergeAll(rootSettingsLayer, rootTopicsLayer, rootResourceLayer, rootLifecycleLayer).pipe(
  Layer.provideMerge(rootServicesLayer),
);

const rootModule: IModule = {
  name: '@cloudbeaver/core-root',
  effectLayer: coreRootLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(NetworkStateService))
      .addSingleton(Bootstrap, proxy(RootBootstrap))
      .addSingleton(Bootstrap, proxy(SessionExpireService))
      .addSingleton(Bootstrap, proxy(WindowEventsService))
      .addSingleton(Dependency, proxy(ServerNodeService))
      .addSingleton(Dependency, proxy(SessionExpireEventService))
      .addSingleton(Dependency, proxy(SessionDataResource))
      .addSingleton(Dependency, proxy(SessionPermissionsResource))
      .addSingleton(Dependency, proxy(ServerLicenseStatusResource))
      .addSingleton(Dependency, proxy(ServerResourceQuotasResource))
      .addSingleton(Dependency, proxy(ProductInfoResource))
      .addSingleton(Dependency, proxy(PasswordPolicyResource))
      .addSingleton(Dependency, proxy(ServerConfigResource))
      .addSingleton(Dependency, proxy(DefaultNavigatorSettingsResource))
      .addSingleton(Dependency, proxy(FeaturesResource))
      .addSingleton(Dependency, proxy(SessionResource))
      .addSingleton(Dependency, proxy(ServerSettingsResource))
      .addSingleton(AsyncTaskInfoEventHandler, factory(app => app.getEffectService(AsyncTaskEvents), App))
      .addSingleton(ServerSettingsService, factory(app => app.getEffectService(ServerSettingsOverrides), App))
      .addSingleton(ServerDefaultSettingsService, factory(app => app.getEffectService(ServerSettingsDefaults), App))
      .addSingleton(WorkspaceConfigEventHandler, factory(app => app.getEffectService(WorkspaceConfigurationEvents), App))
      .addSingleton(WindowEventsService, factory(app => app.getEffectService(WindowFocusEvents), App))
      .addSingleton(ServerSettingsResource, factory(app => app.getEffectService(ServerSettingsData), App))
      .addSingleton(SettingsTransformationService, factory(app => app.getEffectService(SettingsTransformation), App))
      .addSingleton(ServerSettingsManagerService, factory(app => app.getEffectService(ServerSettingsCatalog), App))
      .addSingleton(
        SessionResource,
        factory(app => app.getEffectService(SessionStateResource), App),
      )
      .addSingleton(
        SessionPermissionsResource,
        factory(app => app.getEffectService(SessionPermissions), App),
      )
      .addSingleton(
        SessionExpireService,
        factory(app => app.getEffectService(SessionExpiration), App),
      )
      .addSingleton(
        SessionEventSource,
        factory(app => app.getEffectService(SessionEvents), App),
      )
      .addSingleton(SessionExpireEventService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionExpirationEvents)), App))
      .addSingleton(
        SessionDataResource,
        factory(app => app.getEffectService(SessionData), App),
      )
      .addSingleton(SessionActionService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionActions)), App))
      .addSingleton(
        ServerResourceQuotasResource,
        factory(app => app.getEffectService(ServerQuotaResource), App),
      )
      .addSingleton(ServerNodeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerNode)), App))
      .addSingleton(ServerLicenseStatusResource, factory(app => app.getEffectService(ServerLicense), App))
      .addSingleton(
        ServerConfigResource,
        factory(app => app.getEffectService(ServerConfiguration), App),
      )
      .addSingleton(RootBootstrap, factory(app => app.getEffectService(RootSettingsBootstrap), App))
      .addSingleton(ObjectSettingsEventHandler, factory(app => app.getEffectService(ObjectSettingsEvents), App))
      .addSingleton(
        QuotasService,
        factory(app => app.getEffectService(ServerQuotaAccess), App),
      )
      .addSingleton(ProductInfoResource, factory(app => app.getEffectService(ServerProductInfo), App))
      .addSingleton(PermissionsService, factory(app => app.getEffectService(ApplicationPermissions).legacy, App))
      .addSingleton(NetworkStateService, factory(app => app.getEffectService(NetworkState), App))
      .addSingleton(PasswordPolicyResource, factory(app => app.getEffectService(ServerPasswordPolicy), App))
      .addSingleton(FeaturesResource, factory(app => app.getEffectService(ApplicationFeatures), App))
      .addSingleton(DefaultNavigatorSettingsResource, factory(app => app.getEffectService(NavigatorDefaults), App))
      .addSingleton(
        DataSynchronizationService,
        factory(app => app.getEffectService(DataSynchronization).legacy, App),
      )
      .addSingleton(AsyncTaskInfoService, factory(app => app.getEffectService(AsyncTasks).legacy, App));
  },
};

export default ModuleRegistry.add(rootModule);
