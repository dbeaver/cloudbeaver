/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ConfigurationWizardService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardService.js';
import { ConfigurationWizardScreenService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardScreenService.js';
import { AdministrationScreenService } from './AdministrationScreen/AdministrationScreenService.js';
import { AdministrationLocaleService } from './AdministrationLocaleService.js';
import { AdministrationItemService } from './AdministrationItem/AdministrationItemService.js';
import { ServerConfigurationFeatureGroupsService } from './ServerConfigurationFeatureGroupsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AdministrationLocaleService);
      registerBootstrapSlot(provider => provider.getService(AdministrationLocaleService));
      registerBootstrapSlot(provider => provider.getService(ConfigurationWizardScreenService));
    } else {
      serviceCollection.addSingleton(Bootstrap, AdministrationLocaleService).addSingleton(Bootstrap, proxy(ConfigurationWizardScreenService));
    }

    serviceCollection
      .addSingleton(AdministrationItemService)
      .addSingleton(ServerConfigurationFeatureGroupsService)
      .addSingleton(ConfigurationWizardService)
      .addSingleton(ConfigurationWizardScreenService)
      .addSingleton(AdministrationScreenService);
  },
});
