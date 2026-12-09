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

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class DataGridStartup extends Context.Service<DataGridStartup, { readonly plugin: PluginBootstrap; readonly locale: LocaleService }>()(
  '@cloudbeaver/plugin-data-grid/DataGridStartup',
) {
  static readonly layer = Layer.effect(
    DataGridStartup,
    Effect.map(Localization, localization => DataGridStartup.of({ plugin: new PluginBootstrap(), locale: new LocaleService(localization) })),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-grid',
  effectLayer: DataGridStartup.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataGridStartup).plugin, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataGridStartup).locale, App));
  },
});
