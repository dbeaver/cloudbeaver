/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { WizardTopAppBar } from '@cloudbeaver/plugin-administration';

import { LocaleService } from './LocaleService.js';
import { LocalizationAdministrationPluginBootstrap } from './PluginBootstrap.js';

class AdministrationLocaleStartup extends Context.Service<
  AdministrationLocaleStartup,
  { readonly locale: LocaleService; readonly selector: LocalizationAdministrationPluginBootstrap }
>()('@cloudbeaver/plugin-localization-administration/AdministrationLocaleStartup') {
  static readonly layer = Layer.effect(
    AdministrationLocaleStartup,
    Effect.gen(function* () {
      const localization = yield* Localization;
      const topBar = yield* WizardTopAppBar;
      return AdministrationLocaleStartup.of({ locale: new LocaleService(localization), selector: new LocalizationAdministrationPluginBootstrap(topBar) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-localization-administration',
  effectLayer: AdministrationLocaleStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, WizardTopAppBar.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationLocaleStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationLocaleStartup).selector, App));
  },
});
