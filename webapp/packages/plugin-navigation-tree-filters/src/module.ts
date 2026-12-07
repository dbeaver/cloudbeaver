/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { NavigationTreeFiltersBootstrap } from './NavigationTreeFiltersBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-filters',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(NavigationTreeFiltersBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(NavigationTreeFiltersBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, NavigationTreeFiltersBootstrap).addSingleton(Bootstrap, LocaleService);
    }
  },
});
