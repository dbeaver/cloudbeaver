/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SqlEditorTabService } from './SqlEditorTabService.js';
import { SqlEditorNavigatorService } from './SqlEditorNavigatorService.js';
import { SqlEditorBootstrap } from './SqlEditorBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(SqlEditorBootstrap));
      registerBootstrapSlot(provider => provider.getService(SqlEditorTabService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(SqlEditorBootstrap))
        .addSingleton(Bootstrap, proxy(SqlEditorTabService));
    }

    serviceCollection.addSingleton(SqlEditorTabService).addSingleton(SqlEditorBootstrap).addSingleton(SqlEditorNavigatorService);
  },
});
