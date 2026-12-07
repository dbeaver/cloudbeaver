/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import {
  registerSessionExpireWarningDialogSlot,
  SessionExpireWarningDialogBootstrap,
} from './SessionExpireWarningDialog/SessionExpireWarningDialogBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerSessionExpiredDialogSlot, SessionExpiredDialogBootstrap } from './SessionExpireDialog/SessionExpiredDialogBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-session-expiration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(SessionExpireWarningDialogBootstrap).addSingleton(PluginBootstrap);

      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerSessionExpireWarningDialogSlot(registerBootstrapSlot);
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerSessionExpiredDialogSlot(registerBootstrapSlot);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, SessionExpireWarningDialogBootstrap)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, SessionExpiredDialogBootstrap);
    }
  },
});
