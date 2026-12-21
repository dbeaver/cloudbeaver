/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { bindLocalizationService } from '@cloudbeaver/core-localization/module';
import { ProductTransport } from '@cloudbeaver/core-sdk/module';
import { createProductSettings, bindProductSettings } from '@cloudbeaver/core-settings/module';
import { EffectRuntimeService } from './Effect/lifecycle/EffectRuntimeService.js';

import {
  type IServiceCollection,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ServerSettingsService } from './Settings/ServerSettingsService.js';
import { WorkspaceConfigEventHandler } from './WorkspaceConfigEventHandler.js';
import { WindowEventsService } from './WindowEventsService.js';
import { SettingsTransformationService } from './Settings/SettingsTransformationService.js';
import { ServerSettingsManagerService } from './Settings/ServerSettingsManagerService.js';
import { SessionResource } from './SessionResource.js';
import { SessionPermissionEventHandler } from './SessionPermissionEventHandler.js';
import { SessionPermissionsResource } from './SessionPermissionsResource.js';
import { SessionInfoEventHandler } from './SessionInfoEventHandler.js';
import { SessionExpireService } from './SessionExpireService.js';
import { SessionEventSource } from './SessionEventSource.js';
import { SessionExpireEventService } from './SessionExpireEventService.js';
import { SessionActionService } from './SessionActionService.js';
import { ServerNodeService } from './ServerNodeService.js';
import { ServerLicenseStatusResource } from './ServerLicenseStatusResource.js';
import { ServerConfigResource } from './ServerConfigResource.js';
import { RootBootstrap } from './RootBootstrap.js';
import { ServerConfigEventHandler } from './ServerConfigEventHandler.js';
import { QuotasService } from './QuotasService.js';
import { ProductMetadataAccess } from './Effect/compatibility/ProductMetadataAccess.js';
import { PermissionsService } from './PermissionsService.js';
import { NetworkStateService } from './NetworkStateService.js';
import { BaseFeatures } from './BaseFeatures.js';
import { FeatureCatalogAccess } from './Effect/compatibility/FeatureCatalogAccess.js';
import { DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import { AsyncTaskInfoService } from './AsyncTask/AsyncTaskInfoService.js';
import { AsyncTaskInfoEventHandler } from './AsyncTask/AsyncTaskInfoEventHandler.js';
import { ServerDefaultSettingsService } from './Settings/ServerDefaultSettingsService.js';
import { ObjectSettingsEventHandler } from './ObjectSettingsEventHandler.js';
import { EffectCompatibilityBootstrap } from './Effect/compatibility/EffectCompatibilityBootstrap.js';
import { ServerConfigurationBootstrap } from './ServerConfiguration/compatibility/ServerConfigurationBootstrap.js';
import { ServerConfigCompatibilityBootstrap } from './ServerConfiguration/compatibility/ServerConfigCompatibilityBootstrap.js';
import { ServerSessionBootstrap } from './Effect/compatibility/ServerSessionBootstrap.js';
import { SessionResourceCompatibilityBootstrap } from './Effect/compatibility/SessionResourceCompatibilityBootstrap.js';
import { SessionEventLifecycleBootstrap } from './Effect/compatibility/SessionEventLifecycleBootstrap.js';
import { SessionPermissionAccess } from './Effect/compatibility/SessionPermissionAccess.js';
import { ServerLicenseBootstrap } from './Effect/compatibility/ServerLicenseBootstrap.js';
import { ServerLicenseResourceCompatibilityBootstrap } from './Effect/compatibility/ServerLicenseResourceCompatibilityBootstrap.js';
import { ServerSettingsCatalogBootstrap } from './Effect/compatibility/ServerSettingsCatalogBootstrap.js';
import { SettingsCatalogCompatibilityBootstrap } from './Effect/compatibility/SettingsCatalogCompatibilityBootstrap.js';
import { NavigatorDefaultsBootstrap } from './Effect/compatibility/NavigatorDefaultsBootstrap.js';
import { NavigatorDefaultsCompatibilityBootstrap } from './Effect/compatibility/NavigatorDefaultsCompatibilityBootstrap.js';

export class ProductSession extends Context.Service<ProductSession>()('cloudbeaver/ProductSession', {
  make: Effect.gen(function* acquireProductSession() {
    const application = yield* EffectRuntimeService;
    const { graphql, environment } = yield* ProductTransport;
    const localization = yield* Effect.acquireRelease(
      Effect.sync(() => new LocalizationService()),
      service => Effect.sync(() => service.dispose()),
    );

    const expiry = new SessionExpireService(graphql);
    const effects = yield* Effect.acquireRelease(
      Effect.sync(() => new EffectCompatibilityBootstrap(graphql, expiry, { application })),
      service => Effect.promise(() => service[Symbol.asyncDispose]()),
    );

    const sessionEvents = yield* Effect.acquireRelease(
      Effect.sync(() => new SessionEventSource(expiry, environment)),
      source => Effect.sync(() => source[Symbol.dispose]()),
    );

    const synchronization = yield* Effect.acquireRelease(
      Effect.sync(() => new DataSynchronizationService(() => application.current)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    const configuration = yield* Effect.acquireRelease(
      Effect.sync(() => new ServerConfigurationBootstrap(sessionEvents, effects, synchronization)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const serverSession = yield* Effect.acquireRelease(
      Effect.sync(() => new ServerSessionBootstrap(effects, localization, expiry)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const config = new ServerConfigResource(configuration);
    const sessionInfoEvents = new SessionInfoEventHandler(sessionEvents);
    const session = new SessionResource(serverSession, sessionInfoEvents, config);
    const actions = yield* Effect.acquireRelease(
      Effect.sync(() => new SessionActionService(session)),
      service => Effect.sync(() => service.dispose()),
    );

    const taskEvents = new AsyncTaskInfoEventHandler(sessionEvents);
    const tasks = yield* Effect.acquireRelease(
      Effect.sync(() => new AsyncTaskInfoService(effects, taskEvents)),
      owner => Effect.sync(() => owner.dispose()),
    );

    return {
      tasks,
      quotas: new QuotasService(effects),
      taskEvents,
      application,
      actions,
      effects,
      expiry,
      localization,
      sessionEvents,
      sessionInfoEvents,
      synchronization,
      configuration,
      serverSession,
      config,
      session,
      workspaceEvents: new WorkspaceConfigEventHandler(sessionEvents),
      objectSettingsEvents: new ObjectSettingsEventHandler(sessionEvents),
      settings: createProductSettings(),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function bindProductSession(services: IServiceCollection, source: ProductSession['Service']): void {
  bindLocalizationService(services, source.localization);
  bindProductSettings(services, source.settings);
  services
    .addTransient(SessionExpireService, value(source.expiry))
    .addTransient(SessionEventSource, value(source.sessionEvents))
    .addTransient(EffectCompatibilityBootstrap, value(source.effects))
    .addTransient(DataSynchronizationService, value(source.synchronization))
    .addTransient(WorkspaceConfigEventHandler, value(source.workspaceEvents))
    .addTransient(ObjectSettingsEventHandler, value(source.objectSettingsEvents))
    .addTransient(SessionInfoEventHandler, value(source.sessionInfoEvents))
    .addTransient(ServerSessionBootstrap, value(source.serverSession))
    .addTransient(ServerConfigurationBootstrap, value(source.configuration))
    .addTransient(ServerConfigResource, value(source.config))
    .addTransient(SessionResource, value(source.session))
    .addTransient(SessionActionService, value(source.actions))
    .addTransient(AsyncTaskInfoEventHandler, value(source.taskEvents))
    .addTransient(AsyncTaskInfoService, value(source.tasks))
    .addTransient(QuotasService, value(source.quotas));
}

export class ProductServer extends Context.Service<ProductServer>()('cloudbeaver/ProductServer', {
  make: Effect.gen(function* acquireServer() {
    const state = yield* ProductSession;
    const { graphql } = yield* ProductTransport;
    const application = yield* EffectRuntimeService;
    const { effects, config, expiry, serverSession, session, sessionEvents, sessionInfoEvents, settings, synchronization } = state;
    const activity = yield* Effect.acquireRelease(
      Effect.sync(() => new ClientActivityService()),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    const permissionEvents = new SessionPermissionEventHandler(sessionEvents);
    const access = new SessionPermissionAccess(serverSession);
    const grants = new SessionPermissionsResource(access, serverSession, synchronization, permissionEvents);
    const serverSettings = new ServerSettingsService(config, grants);
    const defaults = new ServerDefaultSettingsService();
    const catalog = new ServerSettingsCatalogBootstrap(effects);
    const manager = new ServerSettingsManagerService(catalog);
    const transforms = new SettingsTransformationService();
    const navigator = new NavigatorDefaultsBootstrap(effects);
    const serverNode = new ServerNodeService(graphql, sessionEvents);
    const expireEvents = new SessionExpireEventService(sessionEvents, expiry);
    const network = new NetworkStateService(graphql);
    const root = new RootBootstrap(settings.resolver, serverSettings, settings.manager, manager, defaults);
    const metadata = new ProductMetadataAccess(effects, state.localization);
    const features = new FeatureCatalogAccess(effects);
    const license = new ServerLicenseBootstrap(effects);
    const status = new ServerLicenseStatusResource(license);
    const permissions = new PermissionsService(grants, config, status);
    const events = new SessionEventLifecycleBootstrap(sessionEvents, session, serverNode, expireEvents);
    const licenseResource = new ServerLicenseResourceCompatibilityBootstrap(effects, status);
    const catalogSettings = new SettingsCatalogCompatibilityBootstrap(effects, manager, defaults, transforms, settings.manager);
    const navigatorDefaults = new NavigatorDefaultsCompatibilityBootstrap(effects, navigator, config);
    const sessionResource = new SessionResourceCompatibilityBootstrap(
      effects,
      session,
      grants,
      sessionInfoEvents,
      permissionEvents,
      access,
      activity,
    );

    const configuration = new ServerConfigCompatibilityBootstrap(effects, config);
    let releaseExpiry: (() => void) | undefined;
    const interceptor = {
      register() {
        releaseExpiry ??= expiry.retainInterceptor(() => !application.isDisposed);
      },
      load() {},
    };

    yield* Effect.addFinalizer(() => Effect.sync(() => releaseExpiry?.()));

    for (const service of [
      network,
      root,
      metadata,
      features,
      events,
      license,
      licenseResource,
      catalogSettings,
      navigatorDefaults,
      sessionResource,
      configuration,
    ]) {
      yield* Effect.addFinalizer(() => Effect.sync(() => service[Symbol.dispose]()));
    }

    return {
      activity,
      baseFeatures: new BaseFeatures(),
      permissionEvents,
      access,
      grants,
      serverSettings,
      defaults,
      catalog,
      manager,
      transforms,
      navigator,
      serverNode,
      expireEvents,
      network,
      root,
      metadata,
      features,
      license,
      status,
      permissions,
      startup: [
        network,
        root,
        interceptor,
        effects,
        metadata,
        features,
        serverSession,
        events,
        license,
        licenseResource,
        catalogSettings,
        navigatorDefaults,
        sessionResource,
        state.configuration,
        configuration,
      ],
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function productServer(services: Context.Context<never>): ProductServer['Service'] {
  return Context.getUnsafe(services, ProductServer);
}

export function bindProductServer(services: IServiceCollection, server: ProductServer['Service']): void {
  services
    .addTransient(BaseFeatures, value(server.baseFeatures))
    .addTransient(SessionPermissionEventHandler, value(server.permissionEvents))
    .addTransient(SessionPermissionAccess, value(server.access))
    .addTransient(SessionPermissionsResource, value(server.grants))
    .addTransient(ServerSettingsService, value(server.serverSettings))
    .addTransient(ServerDefaultSettingsService, value(server.defaults))
    .addTransient(ServerSettingsCatalogBootstrap, value(server.catalog))
    .addTransient(ServerSettingsManagerService, value(server.manager))
    .addTransient(SettingsTransformationService, value(server.transforms))
    .addTransient(NavigatorDefaultsBootstrap, value(server.navigator))
    .addTransient(ServerNodeService, value(server.serverNode))
    .addTransient(SessionExpireEventService, value(server.expireEvents))
    .addTransient(NetworkStateService, value(server.network))
    .addTransient(RootBootstrap, value(server.root))
    .addTransient(ProductMetadataAccess, value(server.metadata))
    .addTransient(FeatureCatalogAccess, value(server.features))
    .addTransient(ServerLicenseBootstrap, value(server.license))
    .addTransient(ServerLicenseStatusResource, value(server.status))
    .addTransient(PermissionsService, value(server.permissions));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-root',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: Context.Context<never>,
  ) => {
    const server = services && Context.getOrUndefined(services, ProductServer);

    if (registerBootstrapSlot && server) {
      for (const hook of server.startup) {
        registerBootstrapSlot(() => hook);
      }
    } else {
      serviceCollection
        .addTransient(Bootstrap, proxy(NetworkStateService))
        .addTransient(Bootstrap, proxy(RootBootstrap))
        .addTransient(Bootstrap, proxy(SessionExpireService))
        .addTransient(Bootstrap, proxy(EffectCompatibilityBootstrap))
        .addTransient(Bootstrap, proxy(ProductMetadataAccess))
        .addTransient(Bootstrap, proxy(FeatureCatalogAccess))
        .addTransient(Bootstrap, proxy(ServerSessionBootstrap))
        .addSingleton(Bootstrap, SessionEventLifecycleBootstrap)
        .addTransient(Bootstrap, proxy(ServerLicenseBootstrap))
        .addSingleton(Bootstrap, ServerLicenseResourceCompatibilityBootstrap)
        .addSingleton(Bootstrap, SettingsCatalogCompatibilityBootstrap)
        .addSingleton(Bootstrap, NavigatorDefaultsCompatibilityBootstrap)
        .addSingleton(Bootstrap, SessionResourceCompatibilityBootstrap)
        .addTransient(Bootstrap, proxy(ServerConfigurationBootstrap))
        .addSingleton(Bootstrap, ServerConfigCompatibilityBootstrap);
    }

    serviceCollection
      .addSingleton(WindowEventsService, () => {
        const service = new WindowEventsService();
        service.register();

        return service;
      })
      .addSingleton(ServerConfigEventHandler);

    if (!serviceCollection.getDescriptors(BaseFeatures).length) {
      serviceCollection.addSingleton(BaseFeatures);
    }

    if (!serviceCollection.getDescriptors(NetworkStateService).length) {
      serviceCollection
        .addSingleton(SessionPermissionEventHandler)
        .addSingleton(SessionPermissionAccess)
        .addSingleton(SessionPermissionsResource)
        .addSingleton(ServerSettingsService)
        .addSingleton(ServerDefaultSettingsService)
        .addSingleton(ServerSettingsCatalogBootstrap)
        .addSingleton(ServerSettingsManagerService)
        .addSingleton(SettingsTransformationService)
        .addSingleton(NavigatorDefaultsBootstrap)
        .addSingleton(ServerNodeService)
        .addSingleton(SessionExpireEventService)
        .addSingleton(NetworkStateService)
        .addSingleton(RootBootstrap)
        .addSingleton(ProductMetadataAccess)
        .addSingleton(FeatureCatalogAccess)
        .addSingleton(ServerLicenseBootstrap)
        .addSingleton(ServerLicenseStatusResource)
        .addSingleton(PermissionsService);
    }

    if (!serviceCollection.getDescriptors(SessionExpireService).length) {
      serviceCollection
        .addSingleton(SessionExpireService)
        .addSingleton(SessionEventSource)
        .addSingleton(EffectCompatibilityBootstrap)
        .addSingleton(DataSynchronizationService)
        .addSingleton(WorkspaceConfigEventHandler)
        .addSingleton(ObjectSettingsEventHandler)
        .addSingleton(SessionInfoEventHandler)
        .addSingleton(ServerSessionBootstrap)
        .addSingleton(ServerConfigurationBootstrap)
        .addSingleton(ServerConfigResource)
        .addSingleton(SessionResource)
        .addSingleton(SessionActionService)
        .addSingleton(AsyncTaskInfoEventHandler)
        .addSingleton(AsyncTaskInfoService)
        .addSingleton(QuotasService);
    }
  },
});
