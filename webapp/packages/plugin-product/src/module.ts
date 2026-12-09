/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { ActiveUser } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerProductInfo } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { ProductBootstrap } from './ProductBootstrap.js';
import { LocaleService } from './LocaleService.js';

class ProductStartup extends Context.Service<ProductStartup, { readonly locale: LocaleService; readonly menu: ProductBootstrap }>()(
  '@cloudbeaver/plugin-product/ProductStartup',
) {
  static readonly layer = Layer.effect(
    ProductStartup,
    Effect.gen(function* makeProductStartup() {
      const localization = yield* Localization;
      const product = yield* ServerProductInfo;
      const user = yield* ActiveUser;
      const dialogs = yield* CommonDialogs;
      const menus = yield* Menus;

      return ProductStartup.of({ locale: new LocaleService(localization), menu: new ProductBootstrap(product, user, dialogs, menus) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product',
  effectLayer: ProductStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, coreRootLayer, authenticationLayer, CommonDialogs.layer, actionsAndMenusLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProductStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProductStartup).menu, App));
  },
});
