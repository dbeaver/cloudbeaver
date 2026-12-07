/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { DataSynchronizationService } from '@cloudbeaver/core-root';
import { ResourceManagerEventHandler } from './ResourceManagerEventHandler.js';
import { ResourceManagerResource } from './ResourceManagerResource.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceManagerEventIngress } from './Effect/compatibility/ResourceManagerEventIngress.js';
import { ResourceManagerCompatibilityBootstrap } from './Effect/compatibility/ResourceManagerCompatibilityBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-resource-manager',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(ResourceManagerCompatibilityBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(PluginBootstrap))
        .addSingleton(Bootstrap, proxy(ResourceManagerCompatibilityBootstrap));
    }

    serviceCollection
      .addSingleton(ResourceManagerEventHandler)
      .addSingleton(ResourceManagerEventIngress)
      .addSingleton(ResourceManagerCompatibilityBootstrap)
      .addSingleton(ResourceManagerResource, provider => {
        const resource = new ResourceManagerResource(
          provider.getService(ProjectsService),
          provider.getService(ResourceManagerEventHandler),
          provider.getService(DataSynchronizationService),
          provider.getService(ResourceManagerEventIngress),
        );

        resource.register();

        return resource;
      })
      .addSingleton(PluginBootstrap);
  },
});
