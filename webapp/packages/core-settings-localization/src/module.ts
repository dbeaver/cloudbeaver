/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';

import { SettingsLocalizationService } from './SettingsLocalizationService.js';
import { SettingsLocalizationBootstrap } from './SettingsLocalizationBootstrap.js';
import { LocalizationSettingsManagerService } from './LocalizationSettingsManagerService.js';
import { LocaleService } from './LocaleService.js';

export class LocalizationPreferences extends Context.Service<LocalizationPreferences, Effect.Effect<SettingsLocalizationService>>()(
  '@cloudbeaver/core-settings-localization/LocalizationPreferences',
) {
  static readonly layer = Layer.effect(
    LocalizationPreferences,
    Effect.gen(function* makeLocalizationPreferences() {
      const providers = yield* SettingsProviders;
      return yield* Effect.cached(Effect.sync(() => new SettingsLocalizationService(providers)));
    }),
  );
}

export const localizationPreferencesLayer = LocalizationPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

class LocalizationSettingsStartup extends Context.Service<LocalizationSettingsStartup, {
  readonly sync: Effect.Effect<SettingsLocalizationBootstrap>;
  readonly locale: LocaleService;
  readonly settings: LocalizationSettingsManagerService;
}>()('@cloudbeaver/core-settings-localization/LocalizationSettingsStartup') {
  static readonly layer = Layer.effect(
    LocalizationSettingsStartup,
    Effect.gen(function* makeLocalizationSettingsStartup() {
      const preferences = yield* LocalizationPreferences;
      const localization = yield* Localization;
      const catalog = yield* SettingsCatalog;
      const scope = yield* Effect.scope;

      return LocalizationSettingsStartup.of({
        sync: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(preferences, service => new SettingsLocalizationBootstrap(service, localization)),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        locale: new LocaleService(localization),
        settings: new LocalizationSettingsManagerService(localization, catalog),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings-localization',
  effectLayer: LocalizationSettingsStartup.layer.pipe(
    Layer.provideMerge(localizationPreferencesLayer),
    Layer.provide(Layer.merge(Localization.layer, settingsServicesLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(LocalizationSettingsStartup).sync), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(LocalizationSettingsStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(LocalizationSettingsStartup).settings, App))
      .addSingleton(Dependency, proxy(SettingsLocalizationService))
      .addSingleton(SettingsLocalizationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(LocalizationPreferences)), App));
  },
});
