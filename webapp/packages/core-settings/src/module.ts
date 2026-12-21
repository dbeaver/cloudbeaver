/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  type IServiceCollection,
  value,
  Bootstrap,
  ModuleRegistry,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { UserSettingsResolverService } from './UserSettingsResolverService.js';
import { SettingsResolverService } from './SettingsResolverService.js';
import { SettingsProviderService } from './SettingsProviderService.js';
import { SettingsManagerService } from './SettingsManager/SettingsManagerService.js';
import { registerLocale } from './LocaleService.js';

export function createProductSettings(): {
  resolver: SettingsResolverService;
  userResolver: UserSettingsResolverService;
  provider: SettingsProviderService;
  manager: SettingsManagerService;
} {
  const resolver = new SettingsResolverService();
  const userResolver = new UserSettingsResolverService();

  return { resolver, userResolver, provider: new SettingsProviderService(resolver, userResolver), manager: new SettingsManagerService() };
}

export function bindProductSettings(services: IServiceCollection, source: ReturnType<typeof createProductSettings>): void {
  services
    .addTransient(SettingsResolverService, value(source.resolver))
    .addTransient(UserSettingsResolverService, value(source.userResolver))
    .addTransient(SettingsProviderService, value(source.provider))
    .addTransient(SettingsManagerService, value(source.manager));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
    }

    if (!serviceCollection.getDescriptors(SettingsResolverService).length) {
      serviceCollection
        .addSingleton(SettingsResolverService)
        .addSingleton(UserSettingsResolverService)
        .addSingleton(SettingsProviderService)
        .addSingleton(SettingsManagerService);
    }
  },
});
