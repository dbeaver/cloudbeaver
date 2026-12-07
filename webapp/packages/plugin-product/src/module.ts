/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductMetadataAccess } from '@cloudbeaver/core-root/Effect/compatibility/ProductMetadataAccess.js';
import { ProductBootstrap } from './ProductBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(ProductBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(ProductBootstrap);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        const expiry = provider.getService(SessionExpireService);
        const access = provider.getService(ProductMetadataAccess);
        const dialog = importLazyComponent(() => import('./bindProductInfoDialog.js').then(m => m.bindProductInfoDialog(provider, expiry, access)));

        return { register: () => bootstrap.registerWithDialog(dialog), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, ProductBootstrap);
    }
  },
});
