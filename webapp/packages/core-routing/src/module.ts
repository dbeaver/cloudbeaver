/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect } from 'effect';

import {
  type IServiceCollection,
  value,
  App,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { BorrowedBrowserRouter } from './BrowserRouterOwner.js';
import { WindowsService } from './WindowsService.js';
import { ScreenService } from './Screen/ScreenService.js';
import { RouterService } from './RouterService.js';

export class ProductRouting extends Context.Service<ProductRouting>()('cloudbeaver/ProductRouting', {
  make: (app: App, binding?: BorrowedBrowserRouter) =>
    Effect.gen(function* acquireProductRouting() {
      const router = yield* Effect.acquireRelease(
        Effect.sync(() => new RouterService(app, binding)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );

      const registry = binding?.acquireScreens?.(router);
      const screens = new ScreenService(router, registry);
      const windows = new WindowsService(binding?.acquirePopupWindows?.());

      return { router, screens, windows, registry };
    }),
}) {}

export function bindProductRouting(services: IServiceCollection, source: ProductRouting['Service']): void {
  services
    .addTransient(RouterService, value(source.router))
    .addTransient(ScreenService, value(source.screens))
    .addTransient(WindowsService, value(source.windows));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-routing',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: Context.Context<never>,
  ) => {
    const routing = services && Context.getOrUndefined(services, ProductRouting);

    if (registerBootstrapSlot && routing) {
      registerBootstrapSlot(() => routing.router);
    } else {
      serviceCollection.addTransient(Bootstrap, proxy(RouterService));
    }

    if (!serviceCollection.getDescriptors(RouterService).length) {
      serviceCollection.addSingleton(RouterService, provider => {
        const [binding] = provider.getServices(BorrowedBrowserRouter);
        return new RouterService(provider.getService(App), binding);
      });

      if (registerBootstrapSlot) {
        serviceCollection.addSingleton(WindowsService, provider => {
          const [binding] = provider.getServices(BorrowedBrowserRouter);

          return new WindowsService(binding?.acquirePopupWindows?.());
        });

        serviceCollection.addSingleton(ScreenService, provider => {
          const router = provider.getService(RouterService);
          const [binding] = provider.getServices(BorrowedBrowserRouter);

          return new ScreenService(router, binding?.acquireScreens?.(router));
        });
      } else {
        serviceCollection.addSingleton(WindowsService).addSingleton(ScreenService);
      }
    }
  },
});
