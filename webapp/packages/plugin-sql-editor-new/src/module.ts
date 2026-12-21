/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { productUI } from '@cloudbeaver/core-ui/module';
import { acquireSqlWorkspace } from '@cloudbeaver/plugin-sql-editor/module';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SQLCodeEditorPanelService } from './SQLEditor/SQLCodeEditorPanel/SQLCodeEditorPanelService.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-new',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    if (registerBootstrapSlot && services && productUI(services)) {
      const panel = new SQLCodeEditorPanelService(acquireSqlWorkspace(services).modes);
      const plugin = new PluginBootstrap(panel);
      serviceCollection.addTransient(SQLCodeEditorPanelService, value(panel)).addTransient(PluginBootstrap, value(plugin));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => plugin);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, PluginBootstrap);
    }

    serviceCollection.addSingleton(SQLCodeEditorPanelService);
  },
});
