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
import { ServerSettingsOverrides } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { AdministrationSettingsTabs } from '@cloudbeaver/plugin-settings-administration';

import { SettingsDefaultAdministrationBootstrap } from './SettingsDefaultBootstrap.js';
import { LocaleService } from './LocaleService.js';

class DefaultSettingsStartup extends Context.Service<
  DefaultSettingsStartup,
  { readonly locale: LocaleService; readonly defaults: SettingsDefaultAdministrationBootstrap }
>()('@cloudbeaver/plugin-settings-default-administration/DefaultSettingsStartup') {
  static readonly layer = Layer.effect(
    DefaultSettingsStartup,
    Effect.gen(function* makeDefaultSettingsStartup() {
      const localization = yield* Localization;
      const tabs = yield* AdministrationSettingsTabs;
      const settings = yield* ServerSettingsOverrides;

      return DefaultSettingsStartup.of({ locale: new LocaleService(localization), defaults: new SettingsDefaultAdministrationBootstrap(tabs, settings) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-default-administration',
  effectLayer: DefaultSettingsStartup.layer.pipe(Layer.provide(Layer.mergeAll(Localization.layer, AdministrationSettingsTabs.layer, coreRootLayer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DefaultSettingsStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DefaultSettingsStartup).defaults, App));
  },
});
