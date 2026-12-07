/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionLogHistory } from './Effect/SessionLogHistory.js';
import { SessionLogsEventHandler } from './SessionLogsEventHandler.js';
import { LogViewerService } from './LogViewer/LogViewerService.js';
import { LogViewerBootstrap } from './LogViewer/LogViewerBootstrap.js';
import { LogViewerSettingsService } from './LogViewer/LogViewerSettingsService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-log-viewer',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(LogViewerBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(LogViewerBootstrap));
      registerBootstrapSlot(provider => provider.getService(LogViewerSettingsService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, LogViewerBootstrap)
        .addSingleton(Bootstrap, proxy(LogViewerSettingsService));
    }

    serviceCollection
      .addSingleton(SessionLogHistory)
      .addSingleton(SessionLogsEventHandler)
      .addSingleton(LogViewerService)
      .addSingleton(LogViewerSettingsService);
  },
});
