/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { NavNodeExtensionsService } from './NavTree/NavNodeExtensionsService.js';
import { ConnectionContainers } from './Effect/compatibility/ConnectionContainers.js';
import { ConnectionToolsMenu } from './Effect/compatibility/ConnectionToolsMenu.js';
import { ConnectionReadDemand } from './Effect/compatibility/ConnectionReadDemand.js';
import { ConnectionAdmission } from './Effect/compatibility/ConnectionAdmission.js';
import { ConnectionNavigatorSettings } from './Effect/compatibility/ConnectionNavigatorSettings.js';
import { ConnectionsSettingsService } from './ConnectionsSettingsService.js';
import { ConnectionStateEventHandler } from './ConnectionStateEventHandler.js';
import { ConnectionsManagerService } from './ConnectionsManagerService.js';
import { ConnectionsLocaleService } from './ConnectionsLocaleService.js';
import { ConnectionInfoCompatibilityBootstrap } from './ConnectionInfoCompatibilityBootstrap.js';
import { ConnectionInfoResource } from './ConnectionInfoResource.js';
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

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-connections',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection
        .addSingleton(ConnectionsLocaleService)
        .addSingleton(DriverCatalogAdmissionBootstrap)
        .addSingleton(ConnectionInfoCompatibilityBootstrap);

      registerBootstrapSlot(provider => provider.getService(ConnectionsLocaleService));
      registerBootstrapSlot(provider => provider.getService(DriverCatalogBootstrap));
      registerBootstrapSlot(provider => provider.getService(DriverCatalogAdmissionBootstrap));
      registerBootstrapSlot(provider => provider.getService(ConnectionInfoCompatibilityBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, ConnectionsLocaleService)
        .addSingleton(Bootstrap, proxy(DriverCatalogBootstrap))
        .addSingleton(Bootstrap, DriverCatalogAdmissionBootstrap)
        .addSingleton(Bootstrap, ConnectionInfoCompatibilityBootstrap);
    }

    serviceCollection
      .addSingleton(DriverCatalogBootstrap)
      .addSingleton(NavNodeExtensionsService)
      .addSingleton(ConnectionContainers)
      .addSingleton(ConnectionToolsMenu)
      .addSingleton(ConnectionReadDemand)
      .addSingleton(ConnectionAdmission)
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
      .addSingleton(ConnectionStateEventHandler)
      .addSingleton(ConnectionsManagerService)
      .addSingleton(ConnectionInfoResource)
      .addSingleton(ConnectionInfoExternalNetworkHandlersService)
      .addSingleton(ConnectionAuthProperties)
      .addSingleton(ConnectionInfoEventHandler)
      .addSingleton(ConnectionFolderOperations)
      .addSingleton(ConnectionExecutionContextService)
      .addSingleton(ConnectionFolderEventHandler)
      .addSingleton(ConnectionOrigins)
      .addSingleton(ConnectionExecutionContexts);
  },
});
