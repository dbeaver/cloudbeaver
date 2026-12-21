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
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { SettingsLocalizationService } from './SettingsLocalizationService.js';
import { SettingsLocalizationBootstrap } from './SettingsLocalizationBootstrap.js';
import { LocalizationSettingsManagerService } from './LocalizationSettingsManagerService.js';
import { registerLocale } from './LocaleService.js';

class LanguagePreferences extends Context.Service<LanguagePreferences>()('cloudbeaver/LanguagePreferences', {
  make: Effect.gen(function* acquireLanguagePreferences() {
    const { settings, localization } = yield* ProductSession;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new SettingsLocalizationService(settings.provider)),
      service => Effect.sync(() => service.dispose()),
    );

    const sync = yield* Effect.acquireRelease(
      Effect.sync(() => new SettingsLocalizationBootstrap(preferences, localization)),
      service => Effect.sync(() => service.dispose()),
    );

    const manager = yield* Effect.acquireRelease(
      Effect.sync(() => new LocalizationSettingsManagerService(localization, settings.manager)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    return { preferences, sync, manager };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireLanguagePreferences(services?: ApplicationServices): LanguagePreferences['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!services || !registration) {
    return undefined;
  }

  return Context.get(
    registration.acquire(LanguagePreferences.layer, Context.make(ProductSession, Context.getUnsafe(services, ProductSession))),
    LanguagePreferences,
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings-localization',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const language = acquireLanguagePreferences(services);

    if (registerBootstrapSlot && language) {
      serviceCollection
        .addTransient(SettingsLocalizationService, value(language.preferences))
        .addTransient(SettingsLocalizationBootstrap, value(language.sync))
        .addTransient(LocalizationSettingsManagerService, value(language.manager));

      registerBootstrapSlot(() => {
        language.preferences.register();
        return language.sync;
      });

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => language.manager);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, SettingsLocalizationBootstrap)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, LocalizationSettingsManagerService);
    }

    serviceCollection.addSingleton(SettingsLocalizationService, provider => {
      const service = new SettingsLocalizationService(provider.getService(SettingsProviderService));

      service.register();

      return service;
    });
  },
});
