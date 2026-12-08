/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { PermissionsService, ServerConfigResource, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ScreenService } from '@cloudbeaver/core-routing';
import { StorageService } from '@cloudbeaver/core-storage';

import { ConfigurationWizardService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardService.js';
import { ConfigurationWizardScreenService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardScreenService.js';
import { AdministrationScreenService } from './AdministrationScreen/AdministrationScreenService.js';
import { AdministrationLocaleService } from './AdministrationLocaleService.js';
import { AdministrationActivation } from './AdministrationItem/AdministrationActivation.js';
import { AdministrationItemService } from './AdministrationItem/AdministrationItemService.js';
import { administrationLayer, AdministrationPresentation } from './AdministrationItem/administrationPresentationLayer.js';
import { AdministrationRegistry } from './AdministrationItem/AdministrationRegistry.js';
import { ServerConfigurationFeatureGroupsService } from './ServerConfigurationFeatureGroupsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AdministrationLocaleService).addSingleton(AdministrationItemService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return new AdministrationItemService();
        }

        const administration = registration.acquire(administrationLayer, Context.empty());

        return new AdministrationItemService(
          Context.get(administration, AdministrationRegistry),
          Context.get(administration, AdministrationActivation),
          Context.get(administration, AdministrationPresentation).signals,
        );
      });

      registerBootstrapSlot(provider => provider.getService(AdministrationLocaleService));
      registerBootstrapSlot(provider => provider.getService(ConfigurationWizardScreenService));
    } else {
      serviceCollection
        .addSingleton(AdministrationItemService)
        .addSingleton(Bootstrap, AdministrationLocaleService)
        .addSingleton(Bootstrap, proxy(ConfigurationWizardScreenService));
    }

    serviceCollection.addSingleton(ServerConfigurationFeatureGroupsService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(ConfigurationWizardService, provider => {
        const items = provider.getService(AdministrationItemService);
        const screen = provider.getService(AdministrationScreenService);
        const notifications = provider.getService(NotificationService);
        const [registration] = provider.getServices(ApplicationRegistration);
        const presentation = registration
          ? Context.get(registration.acquire(administrationLayer, Context.empty()), AdministrationPresentation)
          : undefined;

        return new ConfigurationWizardService(items, screen, notifications, presentation?.readUniqueWizardItems);
      });
    } else {
      serviceCollection.addSingleton(ConfigurationWizardService);
    }

    serviceCollection.addSingleton(ConfigurationWizardScreenService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AdministrationScreenService, provider => {
        const dependencies = [
          provider.getService(SessionPermissionsResource),
          provider.getService(PermissionsService),
          provider.getService(ScreenService),
          provider.getService(AdministrationItemService),
          provider.getService(StorageService),
          provider.getService(ServerConfigResource),
          provider.getService(NotificationService),
        ] as const;

        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return new AdministrationScreenService(...dependencies);
        }

        const administration = registration.acquire(administrationLayer, Context.empty());

        return new AdministrationScreenService(
          ...dependencies,
          Context.get(administration, AdministrationRegistry),
          Context.get(administration, AdministrationPresentation).navigationItems,
        );
      });
    } else {
      serviceCollection.addSingleton(AdministrationScreenService);
    }
  },
});
