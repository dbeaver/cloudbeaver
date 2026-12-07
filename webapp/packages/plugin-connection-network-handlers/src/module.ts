/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductMetadataAccess } from '@cloudbeaver/core-root/Effect/compatibility/ProductMetadataAccess.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionSSHTabService } from './SSH/ConnectionSSHTabService.js';
import { ConnectionSSLTabService } from './SSL/ConnectionSSLTabService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-network-handlers',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(ConnectionSSHTabService);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        const expiry = provider.getService(SessionExpireService);
        const translationSource = provider.getService(LocalizationService);
        const panel = importLazyComponent(() => import('./SSH/bindSSHPanel.js').then(m => m.bindSSHPanel(provider, expiry, translationSource)));

        return { register: () => bootstrap.registerWithPanel(panel), load: () => bootstrap.load() };
      });

      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(ConnectionSSLTabService);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        const expiry = provider.getService(SessionExpireService);
        const access = provider.getService(ProductMetadataAccess);
        const panel = importLazyComponent(() => import('./SSL/bindSSLPanel.js').then(m => m.bindSSLPanel(provider, expiry, access)));

        return { register: () => bootstrap.registerWithPanel(panel), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(ConnectionSSHTabService))
        .addSingleton(Bootstrap, proxy(ConnectionSSLTabService));
    }

    serviceCollection.addSingleton(ConnectionSSHTabService).addSingleton(ConnectionSSLTabService);
  },
});
