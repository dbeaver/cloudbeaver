/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NetworkHandlerCatalogAccess } from './Effect/compatibility/NetworkHandlerCatalogAccess.js';
import { NetworkHandlerTest } from './NetworkHandlerTest.js';
import { registerLocale } from './LocaleService.js';

class NetworkCatalog extends Context.Service<NetworkCatalog, NetworkHandlerCatalogAccess>()('cloudbeaver/NetworkCatalog') {
  static readonly layer = Layer.effect(
    this,
    Effect.flatMap(ProductSession, ({ effects }) =>
      Effect.acquireRelease(
        Effect.sync(() => new NetworkHandlerCatalogAccess(effects)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      ),
    ),
  );
}

export function acquireNetworkCatalog(services?: ApplicationServices): NetworkHandlerCatalogAccess | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!services || !registration) {
    return undefined;
  }

  return Context.get(
    registration.acquire(NetworkCatalog.layer, Context.make(ProductSession, Context.getUnsafe(services, ProductSession))),
    NetworkCatalog,
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-network-handlers',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const catalog = acquireNetworkCatalog(services);

    if (registerBootstrapSlot && catalog) {
      serviceCollection.addSingleton(NetworkHandlerTest).addTransient(NetworkHandlerCatalogAccess, value(catalog));
      registerBootstrapSlot(() => catalog);
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection
        .addSingleton(NetworkHandlerCatalogAccess)
        .addSingleton(Bootstrap, proxy(NetworkHandlerCatalogAccess))
        .addSingleton(NetworkHandlerTest)
        .addSingleton(Bootstrap, registerLocale);
    }
  },
});
