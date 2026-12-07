/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  type AdministrationItemContentComponent,
  type AdministrationItemDrawerComponent,
  AdministrationItemService,
} from '@cloudbeaver/core-administration';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, Dependency, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ServerLicenseStatusResource } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { LocaleService } from './LocaleService.js';
import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';
import { ProductInfoService } from './ProductInfoService.js';
import { prepareProductInfoProjection } from './registerProductInfo.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product-information-administration',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    let project: ReturnType<typeof prepareProductInfoProjection> | undefined;

    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        provider.getService(ProductInfoService);
      });
    } else {
      serviceCollection.addSingleton(Dependency, proxy(ProductInfoService));
    }

    serviceCollection.addSingleton(ProductInfoNavigationService).addSingleton(ProductInfoService, provider => {
      const service = new ProductInfoService(provider.getService(AdministrationItemService), provider.getService(ServerLicenseStatusResource));

      if (project) {
        project(provider, service);
      } else if (registerBootstrapSlot) {
        service.register(
          importLazyComponent<AdministrationItemContentComponent>(() =>
            import('./bindProductInfoPage.js').then(m => m.bindProductInfoPage(provider, service.tabsContainer)),
          ),
          importLazyComponent<AdministrationItemDrawerComponent>(() =>
            import('./bindProductInfoDrawerItem.js').then(m => m.bindProductInfoDrawerItem(provider)),
          ),
        );
      } else {
        service.register();
      }

      return service;
    });

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        if (registration) {
          // Acquire only the inert owner. Publish at first tab-writer resolution, or at the existing eager fallback.
          project = prepareProductInfoProjection(registration);
        }

        return provider.getService(LocaleService);
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService);
    }
  },
});
