/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { NotificationService } from './NotificationService.js';
import { LocaleService } from './LocaleService.js';
import { ExceptionsCatcherService } from './ExceptionsCatcherService.js';
import { EventsSettingsService } from './EventsSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-events',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(ExceptionsCatcherService));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(EventsSettingsService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(ExceptionsCatcherService))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(EventsSettingsService));
    }

    serviceCollection.addSingleton(EventsSettingsService).addSingleton(NotificationService).addSingleton(ExceptionsCatcherService);
  },
});
