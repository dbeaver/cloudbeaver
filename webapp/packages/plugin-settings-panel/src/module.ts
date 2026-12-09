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

import { SettingsPanelPluginBootstrap } from './SettingsPanelPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class SettingsPanelStartup extends Context.Service<
  SettingsPanelStartup,
  { readonly locale: LocaleService; readonly panel: SettingsPanelPluginBootstrap }
>()('@cloudbeaver/plugin-settings-panel/SettingsPanelStartup') {
  static readonly layer = Layer.effect(
    SettingsPanelStartup,
    Effect.map(Localization, localization => SettingsPanelStartup.of({
      locale: new LocaleService(localization),
      panel: new SettingsPanelPluginBootstrap(),
    })),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-panel',
  effectLayer: SettingsPanelStartup.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsPanelStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsPanelStartup).panel, App));
  },
});
