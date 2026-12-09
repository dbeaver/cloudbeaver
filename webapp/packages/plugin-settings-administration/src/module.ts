/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { AdministrationItems } from '@cloudbeaver/core-administration';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';

import { AdministrationSettingsTabs, SettingsAdministrationService } from './SettingsAdministrationService.js';
import { SettingsAdministrationPluginBootstrap } from './SettingsAdministrationPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class SettingsAdministrationStartup extends Context.Service<
  SettingsAdministrationStartup,
  { readonly locale: LocaleService; readonly settings: SettingsAdministrationPluginBootstrap }
>()('@cloudbeaver/plugin-settings-administration/SettingsAdministrationStartup') {
  static readonly layer = Layer.effect(
    SettingsAdministrationStartup,
    Effect.gen(function* makeSettingsAdministrationStartup() {
      const localization = yield* Localization;
      const items = yield* AdministrationItems;
      const tabs = yield* AdministrationSettingsTabs;
      const dialogs = yield* CommonDialogs;

      return SettingsAdministrationStartup.of({
        locale: new LocaleService(localization),
        settings: new SettingsAdministrationPluginBootstrap(items, tabs, dialogs),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-administration',
  effectLayer: SettingsAdministrationStartup.layer.pipe(
    Layer.provideMerge(AdministrationSettingsTabs.layer),
    Layer.provide(Layer.mergeAll(Localization.layer, AdministrationItems.layer, CommonDialogs.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsAdministrationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsAdministrationStartup).settings, App))
      .addSingleton(SettingsAdministrationService, factory(app => app.getEffectService(AdministrationSettingsTabs), App));
  },
});
