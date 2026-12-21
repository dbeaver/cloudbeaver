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
import { ProductBootstrap } from './ProductBootstrap.js';
import { registerLocale } from './LocaleService.js';

import { acquireVersionUpdates } from '@cloudbeaver/core-version-update/module';
export default ModuleRegistry.add({
  name: '@cloudbeaver/product-default-impl',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const updates = acquireVersionUpdates(services);

    if (registerBootstrapSlot && services && updates) {
      const bootstrap = new ProductBootstrap(updates);
      serviceCollection.addTransient(ProductBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, ProductBootstrap);
    }
  },
});
