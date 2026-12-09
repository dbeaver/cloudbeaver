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
import { VersionUpdates, versionUpdatesLayer } from '@cloudbeaver/core-version-update/module';

import { ProductBootstrap } from './ProductBootstrap.js';
import { LocaleService } from './LocaleService.js';

class DefaultProductStartup extends Context.Service<
  DefaultProductStartup,
  { readonly locale: LocaleService; readonly product: Effect.Effect<ProductBootstrap> }
>()('@cloudbeaver/product-default-impl/DefaultProductStartup') {
  static readonly layer = Layer.effect(
    DefaultProductStartup,
    Effect.gen(function* makeDefaultProductStartup() {
      const localization = yield* Localization;
      const updates = yield* VersionUpdates;

      return DefaultProductStartup.of({
        locale: new LocaleService(localization),
        product: yield* Effect.cached(Effect.map(updates, service => new ProductBootstrap(service))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/product-default-impl',
  effectLayer: DefaultProductStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, versionUpdatesLayer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DefaultProductStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DefaultProductStartup).product), App));
  },
});
