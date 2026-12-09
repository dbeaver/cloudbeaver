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

class LocaleStartup extends Context.Service<LocaleStartup, PluginBootstrap>()('@cloudbeaver/plugin-localization/LocaleStartup') {
  static readonly layer = Layer.effect(
    LocaleStartup,
    Effect.acquireRelease(
      Effect.map(Localization, localization => new PluginBootstrap(localization)),
      bootstrap => Effect.sync(() => bootstrap.releaseLocaleReaction()),
    ),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-localization',
  effectLayer: LocaleStartup.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(LocaleStartup), App));
  },
});
