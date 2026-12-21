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
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { productUI } from '@cloudbeaver/core-ui/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { acquireAIProfiles } from '@cloudbeaver/plugin-ai-profiles/module';
import { acquireAIAdministration } from '@cloudbeaver/plugin-ai-administration/module';

import { AIEngineDescriptorAccess } from './AIProfiles/AIEngineDescriptorAccess.js';
import { AIProfileFormService } from './AIProfiles/AIProfileForm/AIProfileFormService.js';
import { AIProfileFormTabBootstrap } from './AIProfiles/AIProfileForm/AIProfileFormTabBootstrap.js';
import { AIProfilesAdministrationBootstrap } from './AIProfilesAdministrationBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const profiles = acquireAIProfiles(services);
    const admin = acquireAIAdministration(services);

    if (registerBootstrapSlot && services && ui && profiles && admin) {
      const { effects, expiry } = Context.getUnsafe(services, ProductSession);
      const engines = new AIEngineDescriptorAccess(effects, expiry);
      const form = new AIProfileFormService(
        ui.localization,
        ui.notifications,
        ui.optionsPanel,
        ui.dialogs,
        profiles.profiles,
        profiles.credentials,
        engines,
        effects,
      );

      const bootstrap = new AIProfilesAdministrationBootstrap(admin.bootstrap, admin.tabs);
      const tab = new AIProfileFormTabBootstrap(form);
      ui.registration.acquire(
        Layer.effectDiscard(
          Effect.gen(function* retainProfiles() {
            yield* Effect.addFinalizer(() => Effect.sync(() => engines[Symbol.dispose]()));
            yield* Effect.addFinalizer(() => Effect.promise(() => form[Symbol.asyncDispose]()));
          }),
        ),
        Context.empty(),
      );

      serviceCollection
        .addTransient(AIProfileFormTabBootstrap, value(tab))
        .addTransient(AIProfilesAdministrationBootstrap, value(bootstrap))
        .addTransient(AIEngineDescriptorAccess, value(engines))
        .addTransient(AIProfileFormService, value(form));

      registerBootstrapSlot(() => bootstrap);
      registerBootstrapSlot(() => tab);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => engines);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(AIProfilesAdministrationBootstrap))
        .addSingleton(Bootstrap, AIProfileFormTabBootstrap)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(AIEngineDescriptorAccess));
    }

    serviceCollection.addSingleton(AIProfilesAdministrationBootstrap).addSingleton(AIEngineDescriptorAccess).addSingleton(AIProfileFormService);
  },
});
