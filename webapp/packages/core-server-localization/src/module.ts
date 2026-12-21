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
import { ServerLocalizationService } from './ServerLocalizationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-server-localization',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const { config, localization } = Context.getUnsafe(services, ProductSession);
      const bootstrap = new ServerLocalizationService(config, localization);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()))), Context.empty());
      serviceCollection.addTransient(ServerLocalizationService, value(bootstrap));
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, ServerLocalizationService);
    }
  },
});
