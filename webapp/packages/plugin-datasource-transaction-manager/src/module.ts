/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { TransactionManagerBootstrap } from './TransactionManagerBootstrap.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';
import { TransactionLogCountBootstrap } from './TransactionLog/TransactionLogCountBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { TransactionLogCountEventHandler } from './TransactionLog/TransactionLogCountEventHandler.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-transaction-manager',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(TransactionManagerBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(TransactionLogCountBootstrap));
      registerBootstrapSlot(provider => provider.getService(TransactionManagerBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(TransactionLogCountBootstrap))
        .addSingleton(Bootstrap, TransactionManagerBootstrap);
    }

    serviceCollection
      .addSingleton(TransactionLogCountEventHandler)
      .addSingleton(TransactionManagerSettingsService, provider => {
        const service = new TransactionManagerSettingsService(provider.getService(SettingsProviderService));
        service.register();

        return service;
      })
      .addSingleton(TransactionLogCountBootstrap);
  },
});
