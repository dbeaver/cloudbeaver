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
import { registerLocale } from './LocaleService.js';
import { VersionUpdateService } from './VersionUpdateService.js';

import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductVersion, acquireProductVersion } from '@cloudbeaver/core-version/module';
import { ProductSession } from '@cloudbeaver/core-root/module';

export function versionInstructionSource(services: ApplicationServices): Pick<ProductSession['Service'], 'application' | 'localization'> {
  const { application, localization } = Context.getUnsafe(services, ProductSession);
  return { application, localization };
}

export class VersionUpdates extends Context.Service<VersionUpdates, VersionUpdateService>()('cloudbeaver/VersionUpdates') {
  static readonly layer = Layer.effect(
    this,
    Effect.map(ProductVersion, source => new VersionUpdateService(source)),
  );
}

export function acquireVersionUpdates(services?: ApplicationServices): VersionUpdateService | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
  const source = acquireProductVersion(services);

  if (!registration || !source) {
    return undefined;
  }

  return Context.get(registration.acquire(VersionUpdates.layer, Context.make(ProductVersion, source)), VersionUpdates);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version-update',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owner = acquireVersionUpdates(services);

    if (owner) {
      serviceCollection.addTransient(VersionUpdateService, value(owner));
    } else {
      serviceCollection.addSingleton(VersionUpdateService);
    }

    if (registerBootstrapSlot) {
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
    }
  },
});
