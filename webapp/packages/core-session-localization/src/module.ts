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
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { acquireLanguagePreferences } from '@cloudbeaver/core-settings-localization/module';
import { SessionLocalizationBootstrap } from './SessionLocalizationBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-session-localization',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
    const language = acquireLanguagePreferences(services);

    if (registerBootstrapSlot && services && registration && language) {
      const { session, localization } = Context.getUnsafe(services, ProductSession);
      const bootstrap = new SessionLocalizationBootstrap(session, localization, language.preferences);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.promise(() => bootstrap[Symbol.asyncDispose]()))), Context.empty());
      serviceCollection.addTransient(SessionLocalizationBootstrap, value(bootstrap));
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, SessionLocalizationBootstrap);
    }
  },
});
