/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { acquireAdministrationConfiguration } from '@cloudbeaver/plugin-administration/module';

import { registerLocale } from './LocaleService.js';
import { LocalizationAdministrationPluginBootstrap } from './PluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-localization-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const configuration = acquireAdministrationConfiguration(services);

    if (registerBootstrapSlot && configuration) {
      const bootstrap = new LocalizationAdministrationPluginBootstrap(configuration.wizardHeader);
      serviceCollection.addTransient(LocalizationAdministrationPluginBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, LocalizationAdministrationPluginBootstrap);
    }
  },
});
