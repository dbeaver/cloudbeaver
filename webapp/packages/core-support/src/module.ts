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

import { LocaleService } from './LocaleService.js';
import { SupportInstructions, SupportService } from './SupportService.js';

class SupportLocale extends Context.Service<SupportLocale, LocaleService>()('@cloudbeaver/core-support/SupportLocale') {
  static readonly layer = Layer.effect(SupportLocale, Effect.map(Localization, localization => new LocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-support',
  effectLayer: Layer.merge(SupportInstructions.layer, SupportLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(SupportService, factory(app => app.getEffectService(SupportInstructions), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SupportLocale), App));
  },
});
