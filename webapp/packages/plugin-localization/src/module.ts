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

import { PluginBootstrap } from './PluginBootstrap.js';
import { registerSchemaLocale } from './schemaLocaleRegistration.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-localization',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => {
        const localization = provider.getService(LocalizationService);
        const [registration] = provider.getServices(ApplicationRegistration);

        return registration
          ? { register: () => registerSchemaLocale(localization, registration), load: () => {} }
          : provider.getService(PluginBootstrap);
      });

      serviceCollection.addSingleton(PluginBootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
