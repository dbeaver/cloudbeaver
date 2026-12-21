/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { ConnectionViewPluginBootstrap } from './ConnectionViewPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionViewService } from './ConnectionViewService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-view',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);

    if (registerBootstrapSlot && source) {
      const { operations, forms, server, projects, ui } = source;
      const view = new ConnectionViewService(operations.nodes.manager, operations.navigator);
      serviceCollection.addTransient(ConnectionViewService, value(view));
      registerBootstrapSlot(
        () =>
          new ConnectionViewPluginBootstrap(
            ui.view.actions,
            ui.view.menus,
            forms.settings,
            server.permissions,
            forms.form,
            projects.info,
            view,
            operations.navigator,
            server.navigator,
          ),
      );

      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, ConnectionViewPluginBootstrap).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(ConnectionViewService);
  },
});
