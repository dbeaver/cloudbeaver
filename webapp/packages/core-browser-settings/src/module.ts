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
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { registerLocale } from './LocaleService.js';
import { BrowserSettingsService } from './BrowserSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-browser-settings',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const { settings } = Context.getUnsafe(services, ProductSession);
      const browser = new BrowserSettingsService(settings.provider, settings.manager);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => browser[Symbol.dispose]()))), Context.empty());
      serviceCollection.addTransient(BrowserSettingsService, value(browser));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => browser);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, proxy(BrowserSettingsService));
    }

    serviceCollection.addSingleton(BrowserSettingsService);
  },
});
