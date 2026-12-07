/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { Bootstrap, Dependency, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { Context } from 'effect';

import { AIProfileCredentialsService } from './AIProfileCredentials/AIProfileCredentialsService.js';
import { AIProfileAuthorizationService } from './AIProfileCredentials/AIProfileAuthorizationService.js';
import { AIProfileCredentialsFormService } from './AIProfileCredentials/AIProfileCredentialsFormService.js';
import { AIProfilesResource } from './AIProfilesResource.js';
import { activateAIDefaultProfile, AIDefaultProfileRegistration, AIDefaultProfileRegistrationInputs } from './AIDefaultProfileRegistration.js';
import { AIDefaultProfileService } from './AIDefaultProfileService.js';
import { AIProfilesCompatibilityBootstrap } from './Effect/compatibility/AIProfilesCompatibilityBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(AIProfilesCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(AIProfilesCompatibilityBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, AIProfilesCompatibilityBootstrap);
    }

    serviceCollection.addSingleton(AIProfilesResource);

    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        provider.getService(AIDefaultProfileService);
      });
    } else {
      serviceCollection.addSingleton(Dependency, proxy(AIDefaultProfileService));
    }

    serviceCollection
      .addSingleton(AIDefaultProfileService, provider => {
        const inputs = AIDefaultProfileRegistrationInputs.of([
          provider.getService(AIProfilesResource),
          provider.getService(UserInfoResource),
          provider.getService(SettingsProviderService),
        ]);

        const [registration] = provider.getServices(ApplicationSettingsRegistration);

        if (registration) {
          return Context.get(
            registration.acquire(AIDefaultProfileRegistration.layer, Context.make(AIDefaultProfileRegistrationInputs, inputs)),
            AIDefaultProfileRegistration,
          );
        }

        return activateAIDefaultProfile(inputs);
      })
      .addSingleton(AIProfileCredentialsFormService)
      .addSingleton(AIProfileAuthorizationService)
      .addSingleton(AIProfileCredentialsService);
  },
});
