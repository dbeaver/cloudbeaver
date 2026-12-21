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
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';
import { SettingsUserBootstrap } from './SettingsUserBootstrap.js';
import { UserSettingsService } from './UserSettingsService.js';
import { registerLocale } from './LocaleService.js';

class UserSettings extends Context.Service<UserSettings>()('cloudbeaver/UserSettings', {
  make: Effect.gen(function* acquireSettings() {
    const { userResource, storage } = yield* ProductAuthentication;
    const { settings } = yield* ProductSession;
    const userSettings = yield* Effect.acquireRelease(
      Effect.sync(() => new UserSettingsService(userResource, storage.storage)),
      service => Effect.promise(() => service.dispose()),
    );

    return { userSettings, bootstrap: new SettingsUserBootstrap(settings.userResolver, userSettings) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireUserSettings(services: ApplicationServices, registration: ApplicationRegistration): UserSettings['Service'] {
  const inputs = Context.make(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
  );

  return Context.get(registration.acquire(UserSettings.layer, inputs), UserSettings);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings-user',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const { userSettings, bootstrap } = acquireUserSettings(services, registration);
      serviceCollection.addTransient(UserSettingsService, value(userSettings)).addTransient(SettingsUserBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, proxy(SettingsUserBootstrap));
    }

    serviceCollection.addSingleton(SettingsUserBootstrap).addSingleton(UserSettingsService);
  },
});
