/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { AISettingsService } from './AISettingsService.js';
import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AIAdministrationBootstrap } from './AIAdministrationBootstrap.js';
import { AIAdministrationTabsService } from './AIAdministrationTabsService.js';
import { AIAdministrationNavigationService } from './AIAdministrationNavigationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(AIAdministrationBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(AIAdministrationTabsService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(AIAdministrationBootstrap))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(AIAdministrationTabsService));
    }

    serviceCollection
      .addSingleton(AIAdministrationBootstrap)
      .addSingleton(AISettingsService)
      .addSingleton(AIAdministrationTabsService)
      .addSingleton(AdministrationAISettingsFormService)
      .addSingleton(AIAdministrationNavigationService);
  },
});
