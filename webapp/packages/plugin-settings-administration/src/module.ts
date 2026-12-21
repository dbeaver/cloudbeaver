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
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { SettingsAdministrationService } from './SettingsAdministrationService.js';
import { SettingsAdministrationPluginBootstrap } from './SettingsAdministrationPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

class AdministrationSettings extends Context.Service<AdministrationSettings, SettingsAdministrationService>()('cloudbeaver/AdministrationSettings') {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireSettings() {
      const { application } = yield* ProductSession;
      const settings = yield* Effect.acquireRelease(
        Effect.sync(() => new SettingsAdministrationService()),
        owner => Effect.promise(() => owner.close(owner.page)),
      );

      yield* Effect.acquireRelease(
        Effect.sync(() =>
          application.registry.subscribe(application.session, () => {
            void settings.close(settings.page).catch(error => console.error(error));
          }),
        ),
        release => Effect.sync(release),
      );

      return settings;
    }),
  );
}

export function acquireAdministrationSettings(services?: ApplicationServices): SettingsAdministrationService | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  return Context.get(
    ui.registration.acquire(AdministrationSettings.layer, Context.make(ProductSession, Context.getUnsafe(services, ProductSession))),
    AdministrationSettings,
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const admin = acquireAdministrationScreen(services);
    const owner = acquireAdministrationSettings(services);

    if (registerBootstrapSlot && services && ui && admin && owner) {
      const { settings, expiry } = Context.getUnsafe(services, ProductSession);
      const bootstrap = new SettingsAdministrationPluginBootstrap(
        admin.service,
        owner,
        ui.dialogs,
        settings.resolver,
        ui.notifications,
        settings.manager,
        settings.provider,
        expiry,
      );

      serviceCollection
        .addTransient(SettingsAdministrationService, value(owner))
        .addTransient(SettingsAdministrationPluginBootstrap, value(bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => bootstrap);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, SettingsAdministrationPluginBootstrap);
    }

    serviceCollection.addSingleton(SettingsAdministrationService);
  },
});
