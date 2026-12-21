/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { acquireVersionUpdates } from '@cloudbeaver/core-version-update/module';

import { registerLocale } from './LocaleService.js';
import { PluginBootstrap, prepareVersionUpdatePanels } from './PluginBootstrap.js';
import { versionUpdateTabLayer } from './versionUpdateTabLayer.js';

import { acquireProductInformation } from '@cloudbeaver/plugin-product-information-administration/module';
export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-version-update-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const info = acquireProductInformation(services);
    const updates = acquireVersionUpdates(services);

    if (registerBootstrapSlot && info && updates) {
      registerBootstrapSlot(() => {
        const tabs = info.publish();
        return {
          register() {
            const { panel, generalInstructions } = prepareVersionUpdatePanels(info, updates);
            info.registration.acquire(
              versionUpdateTabLayer(tab => tabs.retainSubItem({ ...tab, panel })),
              Context.empty(),
            );

            updates.registerGeneralInstruction(generalInstructions);
          },
          load() {},
        };
      });

      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, registerLocale);
    }
  },
});
