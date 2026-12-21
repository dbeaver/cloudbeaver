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
import { VersionService } from './VersionService.js';
import { registerLocale } from './VersionLocaleService.js';

import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductSession } from '@cloudbeaver/core-root/module';

export class ProductVersion extends Context.Service<ProductVersion, VersionService>()('cloudbeaver/ProductVersion') {
  static readonly layer = Layer.effect(
    this,
    Effect.map(ProductSession, source => new VersionService(source.config)),
  );
}

export function acquireProductVersion(services?: ApplicationServices): VersionService | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
  const source = services && Context.getOrUndefined(services, ProductSession);

  if (!registration || !source) {
    return undefined;
  }

  return Context.get(registration.acquire(ProductVersion.layer, Context.make(ProductSession, source)), ProductVersion);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owner = acquireProductVersion(services);

    if (owner) {
      serviceCollection.addTransient(VersionService, value(owner));
    } else {
      serviceCollection.addSingleton(VersionService);
    }

    if (registerBootstrapSlot) {
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
    }
  },
});
