/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { registerLocale } from './LocaleService.js';
import { registerSystemInformation } from './registerSystemInformation.js';
import { SystemInformationBootstrap } from './SystemInformationBootstrap.js';

import { acquireProductInformation } from '@cloudbeaver/plugin-product-information-administration/module';
export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-system-information-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const info = acquireProductInformation(services);

    if (registerBootstrapSlot && info) {
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        const tabs = info.publish();
        return { register: () => registerSystemInformation(info.registration, tabs, () => info.expiry.expired), load() {} };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, SystemInformationBootstrap);
    }
  },
});
