/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { App, Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { BorrowedBrowserRouter } from './BrowserRouterOwner.js';
import { WindowsService } from './WindowsService.js';
import { ScreenService } from './Screen/ScreenService.js';
import { RouterService } from './RouterService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-routing',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(provider => provider.getService(RouterService));
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(RouterService));
    }

    serviceCollection
      .addSingleton(RouterService, provider => {
        const [binding] = provider.getServices(BorrowedBrowserRouter);
        return new RouterService(provider.getService(App), binding);
      })
      .addSingleton(WindowsService)
      .addSingleton(ScreenService);
  },
});
