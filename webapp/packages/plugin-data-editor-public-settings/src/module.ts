/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { PluginDataEditorPublicSettingsBootstrap } from './PluginDataEditorPublicSettingsBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-editor-public-settings',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const bootstrap = new PluginDataEditorPublicSettingsBootstrap(Context.getUnsafe(services, ProductSession).settings.manager);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()))), Context.empty());
      serviceCollection.addTransient(PluginDataEditorPublicSettingsBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, PluginDataEditorPublicSettingsBootstrap);
    }
  },
});
