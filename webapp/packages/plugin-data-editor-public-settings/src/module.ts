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
import { SettingsCatalog } from '@cloudbeaver/core-settings';

import { PluginDataEditorPublicSettingsBootstrap } from './PluginDataEditorPublicSettingsBootstrap.js';
import { LocaleService } from './LocaleService.js';

class DataEditorPublicSettingsStartup extends Context.Service<
  DataEditorPublicSettingsStartup,
  { readonly locale: LocaleService; readonly settings: PluginDataEditorPublicSettingsBootstrap }
>()('@cloudbeaver/plugin-data-editor-public-settings/DataEditorPublicSettingsStartup') {
  static readonly layer = Layer.effect(
    DataEditorPublicSettingsStartup,
    Effect.gen(function* makeDataEditorPublicSettingsStartup() {
      const localization = yield* Localization;
      const catalog = yield* SettingsCatalog;
      return DataEditorPublicSettingsStartup.of({
        locale: new LocaleService(localization),
        settings: new PluginDataEditorPublicSettingsBootstrap(catalog),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-editor-public-settings',
  effectLayer: DataEditorPublicSettingsStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, SettingsCatalog.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataEditorPublicSettingsStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataEditorPublicSettingsStartup).settings, App));
  },
});
