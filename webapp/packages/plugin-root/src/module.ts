/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ServerNodeChangedDialogBootstrap } from './ServerNodeChangedDialog/ServerNodeChangedDialogBootstrap.js';
import { NetworkStateNotificationBootstrap } from './NetworkStateNotification/NetworkStateNotificationBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { DataSynchronizationResolverBootstrap } from './DataSynchronization/DataSynchronizationResolverBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-root',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection
        .addSingleton(DataSynchronizationResolverBootstrap)
        .addSingleton(PluginBootstrap)
        .addSingleton(ServerNodeChangedDialogBootstrap)
        .addSingleton(LocaleService)
        .addSingleton(NetworkStateNotificationBootstrap);

      registerBootstrapSlot(provider => provider.getService(DataSynchronizationResolverBootstrap));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(ServerNodeChangedDialogBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(NetworkStateNotificationBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, DataSynchronizationResolverBootstrap)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, ServerNodeChangedDialogBootstrap)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, NetworkStateNotificationBootstrap);
    }
  },
});
