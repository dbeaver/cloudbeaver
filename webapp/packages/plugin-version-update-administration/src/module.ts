/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';
import { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';

import { LocaleService } from './LocaleService.js';
import { PluginBootstrap, prepareVersionUpdatePanels } from './PluginBootstrap.js';
import { versionUpdateTabLayer } from './versionUpdateTabLayer.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-version-update-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(PluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          const bootstrap = provider.getService(PluginBootstrap);

          return { register: () => bootstrap.registerWithProvider(provider), load: () => bootstrap.load() };
        }

        const versionUpdate = provider.getService(VersionUpdateService);
        const tabs = provider.getService(ProductInfoService);

        return {
          register() {
            const { panel, generalInstructions } = prepareVersionUpdatePanels(provider, versionUpdate);

            registration.acquire(
              versionUpdateTabLayer(tab => tabs.retainSubItem({ ...tab, panel })),
              Context.empty(),
            );

            // The common default remains in the normal register order, before edition overrides.
            versionUpdate.registerGeneralInstruction(generalInstructions);
          },
          load: () => {},
        };
      });

      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, LocaleService);
    }
  },
});
