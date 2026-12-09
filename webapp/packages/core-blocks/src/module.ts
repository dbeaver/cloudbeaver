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

import { BlocksLocaleService } from './BlocksLocaleService.js';

class BlocksLocale extends Context.Service<BlocksLocale, BlocksLocaleService>()('@cloudbeaver/core-blocks/BlocksLocale') {
  static readonly layer = Layer.effect(BlocksLocale, Effect.map(Localization, localization => new BlocksLocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-blocks',
  effectLayer: BlocksLocale.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(BlocksLocale), App));
  },
});
