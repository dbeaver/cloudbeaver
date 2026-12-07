/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { ConnectionPreferencesBootstrap } from './ConnectionPreferencesBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionPreferencesPanelService } from './ConnectionPreferencesPanelService.js';
import { ConnectionPreferencesFormService } from './ConnectionPreferencesForm/ConnectionPreferencesFormService.js';
import { ConnectionPreferencesInfoTabService } from './ConnectionPreferencesForm/ConnectionPreferencesFormInfo/ConnectionPreferencesInfoTabService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-preferences',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ConnectionPreferencesBootstrap));
      registerBootstrapSlot(provider => provider.getService(ConnectionPreferencesInfoTabService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(ConnectionPreferencesBootstrap))
        .addSingleton(Bootstrap, proxy(ConnectionPreferencesInfoTabService));
    }

    serviceCollection
      .addSingleton(ConnectionPreferencesInfoTabService)
      .addSingleton(ConnectionPreferencesBootstrap)
      .addSingleton(ConnectionPreferencesPanelService)
      .addSingleton(ConnectionPreferencesFormService);
  },
});
