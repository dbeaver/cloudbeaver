/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { acquireAdministrationConfiguration } from '@cloudbeaver/plugin-administration/module';
import { acquireAdministrationSettings } from '@cloudbeaver/plugin-settings-administration/module';
import { SettingsDefaultAdministrationBootstrap } from './SettingsDefaultBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-default-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owner = acquireAdministrationSettings(services);
    const wizard = acquireAdministrationConfiguration(services);

    if (registerBootstrapSlot && services && owner && wizard) {
      const { settings, configuration } = Context.getUnsafe(services, ProductSession);
      const { serverSettings } = Context.getUnsafe(services, ProductServer);
      const bootstrap = new SettingsDefaultAdministrationBootstrap(owner, serverSettings, settings.resolver, configuration, wizard.manager);
      serviceCollection.addTransient(SettingsDefaultAdministrationBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, SettingsDefaultAdministrationBootstrap);
    }
  },
});
