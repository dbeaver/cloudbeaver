/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { App, Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { PermissionsService, SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductMetadataAccess } from '@cloudbeaver/core-root/Effect/compatibility/ProductMetadataAccess.js';
import { AppLogoPluginBootstrap } from './PluginBootstrap.js';
import { ScreenService } from '@cloudbeaver/core-routing';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-app-logo',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AppLogoPluginBootstrap);
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(AppLogoPluginBootstrap);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        const expiry = provider.getService(SessionExpireService);
        const access = provider.getService(ProductMetadataAccess);
        const permissions = provider.getService(PermissionsService);
        const screens = provider.getService(ScreenService);
        const app = provider.getService(App);
        const isCurrent = () => app.getServiceProvider() === provider;
        const logo = importLazyComponent(() =>
          import('./bindLogo.js').then(m => m.bindLogo(provider, expiry, access, permissions, screens, isCurrent)),
        );

        return { register: () => bootstrap.registerWithLogo(logo), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, AppLogoPluginBootstrap);
    }
  },
});
