/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, Dependency, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { Context } from 'effect';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ResourceManagerSettingsRegistration, ResourceManagerSettingsRegistrationInputs } from './ResourceManagerSettingsRegistration.js';
import { ResourceManagerSettingsService } from './ResourceManagerSettingsService.js';
import { ResourceProjectsResource } from './ResourceProjectsResource.js';
import { ResourceManagerService } from './ResourceManagerService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        provider.getService(ResourceManagerSettingsService);
      });
    } else {
      serviceCollection.addSingleton(Dependency, proxy(ResourceManagerSettingsService));
    }

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(PluginBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, PluginBootstrap);
    }

    serviceCollection
      .addSingleton(ResourceManagerSettingsService, provider => {
        const settingsProviderService = provider.getService(SettingsProviderService);
        const [registration] = provider.getServices(ApplicationSettingsRegistration);

        if (registration) {
          return Context.get(
            registration.acquire(
              ResourceManagerSettingsRegistration.layer,
              Context.make(ResourceManagerSettingsRegistrationInputs, settingsProviderService),
            ),
            ResourceManagerSettingsRegistration,
          );
        }

        const service = new ResourceManagerSettingsService(settingsProviderService);

        service.activate();

        return service;
      })
      .addSingleton(ResourceProjectsResource)
      .addSingleton(ResourceManagerService);
  },
});
