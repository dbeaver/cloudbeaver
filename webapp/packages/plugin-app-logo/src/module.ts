/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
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
import { acquireTopNavigation } from '@cloudbeaver/plugin-top-app-bar/module';
import { acquireProductVersion } from '@cloudbeaver/core-version/module';
import { acquireHolidays } from '@cloudbeaver/plugin-holidays/module';
import { AppLogoPluginBootstrap } from './PluginBootstrap.js';
import { ProductRouting } from '@cloudbeaver/core-routing/module';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-app-logo',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const top = acquireTopNavigation(services);
    const version = acquireProductVersion(services);
    const calendar = acquireHolidays(services);

    if (registerBootstrapSlot && services && top && version && calendar) {
      const bootstrap = new AppLogoPluginBootstrap(top);
      const { application } = Context.getUnsafe(services, ProductSession);
      const { permissions } = Context.getUnsafe(services, ProductServer);
      const { screens } = Context.getUnsafe(services, ProductRouting);
      serviceCollection.addTransient(AppLogoPluginBootstrap, value(bootstrap));
      registerBootstrapSlot(() => {
        const logo = importLazyComponent(() =>
          import('./bindLogo.js').then(m => m.bindLogo(application, permissions, screens, version, calendar.holidays)),
        );

        return { register: () => bootstrap.registerWithLogo(logo), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, AppLogoPluginBootstrap);
    }
  },
});
