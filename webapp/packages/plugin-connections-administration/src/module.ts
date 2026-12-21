/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ConnectionFormAccessTabBootstrap } from './ConnectionFormAccess/ConnectionFormAccessTabBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);

    if (registerBootstrapSlot && source) {
      const { forms, admin, server, projects } = source;
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new ConnectionFormAccessTabBootstrap(forms.form, admin.screen, server.access, server.permissions, projects.info));
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
      serviceCollection.addSingleton(Bootstrap, ConnectionFormAccessTabBootstrap);
    }
  },
});
