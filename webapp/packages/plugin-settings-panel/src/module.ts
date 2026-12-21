/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, value, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsPanelPluginBootstrap } from './SettingsPanelPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-panel',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      const bootstrap = new SettingsPanelPluginBootstrap();
      serviceCollection.addTransient(SettingsPanelPluginBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, SettingsPanelPluginBootstrap);
    }
  },
});
