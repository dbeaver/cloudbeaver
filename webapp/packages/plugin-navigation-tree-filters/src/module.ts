/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { productUI } from '@cloudbeaver/core-ui/module';
import { productNavigation } from '@cloudbeaver/core-navigation-tree/module';

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { registerLocale } from './LocaleService.js';
import { NavigationTreeFiltersBootstrap } from './NavigationTreeFiltersBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-filters',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const navigation = productNavigation(services);

    if (registerBootstrapSlot && ui && navigation) {
      registerBootstrapSlot(
        () => new NavigationTreeFiltersBootstrap(ui.dialogs, ui.view.menus, ui.localization, navigation.navTreeResource, ui.notifications),
      );

      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, NavigationTreeFiltersBootstrap).addSingleton(Bootstrap, registerLocale);
    }
  },
});
