/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ScreenService } from '@cloudbeaver/core-routing';
import { AppScreenService } from './AppScreen/AppScreenService.js';
import { AppScreenBootstrap } from './AppScreen/AppScreenBootstrap.js';
import { SkipNavService } from './AppScreen/SkipNavService.js';
import { AppLocaleService } from './AppLocaleService.js';
import { registerAppLocale } from './AppLocaleRegistration.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-app',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => {
        const localizationService = provider.getService(LocalizationService);
        const [registration] = provider.getServices(ApplicationRegistration);

        return registration
          ? { register: () => registerAppLocale(localizationService, registration), load: () => {} }
          : new AppLocaleService(localizationService);
      });

      registerBootstrapSlot(
        provider =>
          new AppScreenBootstrap(
            provider.getService(ScreenService),
            provider.getService(SkipNavService),
            provider.getService(AppScreenService),
            provider,
          ),
      );
    } else {
      serviceCollection.addSingleton(Bootstrap, AppLocaleService).addSingleton(Bootstrap, AppScreenBootstrap);
    }

    serviceCollection.addSingleton(AppScreenService).addSingleton(SkipNavService);
  },
});
