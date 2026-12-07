/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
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
import { registerSessionExpiryInterceptor } from './Effect/compatibility/registerSessionExpiryInterceptor.js';
import { SessionEventSource } from './SessionEventSource.js';
import { SessionExpireEventService } from './SessionExpireEventService.js';
import { SessionDataResource } from './SessionDataResource.js';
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

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-root',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => provider.getService(NetworkStateService));
      registerBootstrapSlot(provider => provider.getService(RootBootstrap));
      registerSessionExpiryInterceptor(registerBootstrapSlot);
      registerBootstrapSlot(provider => provider.getService(EffectCompatibilityBootstrap));
      registerBootstrapSlot(provider => provider.getService(ProductMetadataAccess));
      registerBootstrapSlot(provider => provider.getService(FeatureCatalogAccess));
      registerBootstrapSlot(provider => provider.getService(ServerSessionBootstrap));
      serviceCollection.addSingleton(SessionEventLifecycleBootstrap);
      registerBootstrapSlot(provider => provider.getService(SessionEventLifecycleBootstrap));
      registerBootstrapSlot(provider => provider.getService(ServerLicenseBootstrap));
      serviceCollection.addSingleton(ServerLicenseResourceCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(ServerLicenseResourceCompatibilityBootstrap));
      serviceCollection.addSingleton(SettingsCatalogCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(SettingsCatalogCompatibilityBootstrap));
      serviceCollection.addSingleton(NavigatorDefaultsCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(NavigatorDefaultsCompatibilityBootstrap));
      serviceCollection.addSingleton(SessionResourceCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(SessionResourceCompatibilityBootstrap));
      registerBootstrapSlot(provider => provider.getService(ServerConfigurationBootstrap));
      serviceCollection.addSingleton(ServerConfigCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(ServerConfigCompatibilityBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(NetworkStateService))
        .addSingleton(Bootstrap, proxy(RootBootstrap))
        .addSingleton(Bootstrap, proxy(SessionExpireService))
        .addSingleton(Bootstrap, proxy(EffectCompatibilityBootstrap))
        .addSingleton(Bootstrap, proxy(ProductMetadataAccess))
        .addSingleton(Bootstrap, proxy(FeatureCatalogAccess))
        .addSingleton(Bootstrap, proxy(ServerSessionBootstrap))
        .addSingleton(Bootstrap, SessionEventLifecycleBootstrap)
        .addSingleton(Bootstrap, proxy(ServerLicenseBootstrap))
        .addSingleton(Bootstrap, ServerLicenseResourceCompatibilityBootstrap)
        .addSingleton(Bootstrap, SettingsCatalogCompatibilityBootstrap)
        .addSingleton(Bootstrap, NavigatorDefaultsCompatibilityBootstrap)
        .addSingleton(Bootstrap, SessionResourceCompatibilityBootstrap)
        .addSingleton(Bootstrap, proxy(ServerConfigurationBootstrap))
        .addSingleton(Bootstrap, ServerConfigCompatibilityBootstrap);
    }

    serviceCollection
      .addSingleton(AsyncTaskInfoEventHandler)
      .addSingleton(ServerSettingsService)
      .addSingleton(ServerDefaultSettingsService)
      .addSingleton(WorkspaceConfigEventHandler)
      .addSingleton(WindowEventsService, () => {
        const service = new WindowEventsService();
        service.register();

        return service;
      })
      .addSingleton(SettingsTransformationService)
      .addSingleton(ServerSettingsManagerService)
      .addSingleton(SessionResource)
      .addSingleton(SessionPermissionEventHandler)
      .addSingleton(SessionPermissionsResource)
      .addSingleton(SessionPermissionAccess)
      .addSingleton(SessionInfoEventHandler)
      .addSingleton(SessionExpireService)
      .addSingleton(SessionEventSource)
      .addSingleton(SessionExpireEventService)
      .addSingleton(SessionDataResource)
      .addSingleton(SessionActionService)
      .addSingleton(ServerNodeService)
      .addSingleton(ServerLicenseStatusResource)
      .addSingleton(ServerConfigResource)
      .addSingleton(ServerConfigurationBootstrap)
      .addSingleton(EffectCompatibilityBootstrap)
      .addSingleton(ServerSessionBootstrap)
      .addSingleton(ServerLicenseBootstrap)
      .addSingleton(ServerSettingsCatalogBootstrap)
      .addSingleton(NavigatorDefaultsBootstrap)
      .addSingleton(RootBootstrap)
      .addSingleton(ServerConfigEventHandler)
      .addSingleton(ObjectSettingsEventHandler)
      .addSingleton(QuotasService)
      .addSingleton(ProductMetadataAccess)
      .addSingleton(PermissionsService)
      .addSingleton(NetworkStateService)
      .addSingleton(BaseFeatures)
      .addSingleton(FeatureCatalogAccess)
      .addSingleton(DataSynchronizationService)
      .addSingleton(AsyncTaskInfoService);
  },
});
