/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsProviderService } from '@cloudbeaver/core-settings';

import { AIUserProfileBootstrap } from './AIUserProfileBootstrap.js';
import { AIProfileCredentialsFormTabBootstrap } from './AIProfileCredentialsForm/AIProfileCredentialsFormTabBootstrap.js';
import { AIProfileCredentialsPanelService } from './AIProfileCredentialsPanelService.js';
import { AIProfilesSettingsService } from './AIProfilesSettingsService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-user-profile',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection
      .addSingleton(AIProfilesSettingsService, provider => {
        const service = new AIProfilesSettingsService(provider.getService(SettingsProviderService));

        service.register();

        return service;
      })
      .addSingleton(AIProfileCredentialsPanelService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AIProfileCredentialsFormTabBootstrap).addSingleton(LocaleService).addSingleton(AIUserProfileBootstrap);
      registerBootstrapSlot(provider => provider.getService(AIProfileCredentialsFormTabBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(AIUserProfileBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, AIProfileCredentialsFormTabBootstrap)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, AIUserProfileBootstrap);
    }
  },
});
