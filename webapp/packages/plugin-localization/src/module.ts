/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';
import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { PluginBootstrap } from './PluginBootstrap.js';
import { registerSchemaLocale } from './schemaLocaleRegistration.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-localization',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
    const session = services && Context.getOrUndefined(services, ProductSession);

    if (registerBootstrapSlot && registration && session) {
      registerBootstrapSlot(() => ({ register: () => registerSchemaLocale(session.localization, registration), load: () => {} }));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
