/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { SessionDataResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ProjectsNavNodeService } from './NodesManager/ProjectsNavNodeService.js';
import { NavTreeResource } from './NodesManager/NavTreeResource.js';
import { NavNodeManagerService } from './NodesManager/NavNodeManagerService.js';
import { NavTreeSettingsService } from './NavTreeSettingsService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-navigation-tree',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(NavNodeManagerService));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, proxy(NavNodeManagerService));
    }

    serviceCollection
      .addSingleton(ProjectsNavNodeService)
      .addSingleton(NavTreeResource, provider => {
        const resource = new NavTreeResource(
          provider.getService(NavTreeSettingsService),
          provider.getService(SessionDataResource),
          provider.getService(UserInfoResource),
          provider.getService(ProjectInfoResource),
          provider.getService(AppAuthService),
          provider.getService(EffectCompatibilityBootstrap),
        );

        resource.register();

        return resource;
      })
      .addSingleton(NavNodeManagerService)
      .addSingleton(NavTreeSettingsService, provider => {
        const service = new NavTreeSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      });
  },
});
