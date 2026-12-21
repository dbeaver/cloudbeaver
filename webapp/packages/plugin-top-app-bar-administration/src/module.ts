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

import { PluginBootstrap } from './PluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-top-app-bar-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const configuration = acquireAdministrationConfiguration(services);

    if (registerBootstrapSlot && configuration) {
      const { header, application, expiry } = configuration;
      const bootstrap = new PluginBootstrap(header);
      serviceCollection.addTransient(PluginBootstrap, value(bootstrap));
      registerBootstrapSlot(() => ({ register: () => bootstrap.registerWithHeader(application, expiry), load: () => bootstrap.load() }));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
