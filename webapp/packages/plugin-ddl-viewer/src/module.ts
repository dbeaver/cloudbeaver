/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ExtendedDDLQueries } from './ExtendedDDLViewer/ExtendedDDLQueries.js';
import { DdlViewerBootstrap } from './DdlViewerBootstrap.js';
import { DDLViewerFooterService } from './DdlViewer/DDLViewerFooterService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ddl-viewer',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(DdlViewerBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(DdlViewerBootstrap);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        const expiry = provider.getService(SessionExpireService);
        const panel = importLazyComponent(() => import('./DdlViewer/bindDDLViewerTabPanel.js').then(m => m.bindDDLViewerTabPanel(provider, expiry)));

        return { register: () => bootstrap.registerWithPanel(panel), load: () => bootstrap.load() };
      });

      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, DdlViewerBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addSingleton(DDLViewerFooterService).addSingleton(ExtendedDDLQueries);
  },
});
