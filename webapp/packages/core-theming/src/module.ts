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
import { CoreSettingsResolver, SettingsCatalog } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';

import { ThemePreferences, ThemeSettingsService } from './ThemeSettingsService.js';
import { ThemeSettingsManagementService } from './ThemeSettingsManagementService.js';
import { ThemeRuntime, ThemeService } from './ThemeService.js';
import { LocaleService } from './LocaleService.js';
import { SystemThemeService } from './SystemThemeService.js';

export const themeLayer = ThemeRuntime.layer.pipe(Layer.provideMerge(ThemePreferences.layer), Layer.provide(settingsServicesLayer));

class ThemeStartup extends Context.Service<
  ThemeStartup,
  { readonly locale: LocaleService; readonly system: Effect.Effect<SystemThemeService>; readonly settings: Effect.Effect<ThemeSettingsManagementService> }
>()('@cloudbeaver/core-theming/ThemeStartup') {
  static readonly layer = Layer.effect(
    ThemeStartup,
    Effect.gen(function* makeThemeStartup() {
      const localization = yield* Localization;
      const theme = yield* ThemeRuntime;
      const resolver = yield* CoreSettingsResolver;
      const catalog = yield* SettingsCatalog;
      const scope = yield* Effect.scope;

      return ThemeStartup.of({
        locale: new LocaleService(localization),
        system: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(theme.service, service => new SystemThemeService(service, resolver)),
            service => Effect.sync(() => service.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        settings: yield* Effect.cached(Effect.map(theme.service, service => new ThemeSettingsManagementService(service, catalog))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-theming',
  effectLayer: ThemeStartup.layer.pipe(Layer.provideMerge(themeLayer), Layer.provide(Layer.merge(Localization.layer, settingsServicesLayer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ThemeService))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ThemeStartup).locale, App))
      .addSingleton(Bootstrap, proxy(SystemThemeService))
      .addSingleton(Dependency, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ThemeStartup).settings), App))
      .addSingleton(SystemThemeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ThemeStartup).system), App))
      .addSingleton(ThemeSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ThemePreferences).service), App))
      .addSingleton(ThemeService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ThemeRuntime).service), App));
  },
});
