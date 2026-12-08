/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';

import { LocaleService } from './LocaleService.js';
import { registerSystemInformation } from './registerSystemInformation.js';
import { SystemInformationBootstrap } from './SystemInformationBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-system-information-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(SystemInformationBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return provider.getService(SystemInformationBootstrap);
        }

        const tabs = provider.getService(ProductInfoService);
        const expiry = provider.getService(SessionExpireService);

        return {
          register: () => registerSystemInformation(registration, tabs, () => expiry.expired),
          load: () => {},
        };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, SystemInformationBootstrap);
    }
  },
});
