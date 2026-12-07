/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { AIEngineDescriptorAccess } from './AIProfiles/AIEngineDescriptorAccess.js';
import { AIProfileFormService } from './AIProfiles/AIProfileForm/AIProfileFormService.js';
import { AIProfileFormTabBootstrap } from './AIProfiles/AIProfileForm/AIProfileFormTabBootstrap.js';
import { AIProfilesAdministrationBootstrap } from './AIProfilesAdministrationBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AIProfileFormTabBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(AIProfilesAdministrationBootstrap));
      registerBootstrapSlot(provider => provider.getService(AIProfileFormTabBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(AIEngineDescriptorAccess));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(AIProfilesAdministrationBootstrap))
        .addSingleton(Bootstrap, AIProfileFormTabBootstrap)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(AIEngineDescriptorAccess));
    }

    serviceCollection.addSingleton(AIProfilesAdministrationBootstrap).addSingleton(AIEngineDescriptorAccess).addSingleton(AIProfileFormService);
  },
});
