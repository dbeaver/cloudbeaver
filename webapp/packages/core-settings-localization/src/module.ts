/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { SettingsLocalizationService } from './SettingsLocalizationService.js';
import { SettingsLocalizationBootstrap } from './SettingsLocalizationBootstrap.js';
import { LocalizationSettingsManagerService } from './LocalizationSettingsManagerService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings-localization',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(SettingsLocalizationBootstrap).addSingleton(LocaleService).addSingleton(LocalizationSettingsManagerService);
      registerBootstrapSlot(provider => provider.getService(SettingsLocalizationBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(LocalizationSettingsManagerService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, SettingsLocalizationBootstrap)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, LocalizationSettingsManagerService);
    }

    serviceCollection.addSingleton(SettingsLocalizationService, provider => {
      const service = new SettingsLocalizationService(provider.getService(SettingsProviderService));

      service.register();

      return service;
    });
  },
});
