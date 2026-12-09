/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { AdministrationItems, AdministrationScreen } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerLicense } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { ProductInfoService } from './ProductInfoService.js';
import { LocaleService } from './LocaleService.js';
import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';

export class AdministrationProductInfo extends Context.Service<AdministrationProductInfo, Effect.Effect<ProductInfoService>>()(
  '@cloudbeaver/plugin-product-information-administration/AdministrationProductInfo',
) {
  static readonly layer = Layer.effect(
    AdministrationProductInfo,
    Effect.gen(function* makeAdministrationProductInfo() {
      const items = yield* AdministrationItems;
      const license = yield* ServerLicense;

      // Creating the service adds an administration item; preserve its lazy registration.
      return yield* Effect.cached(Effect.sync(() => new ProductInfoService(items, license)));
    }),
  );
}

export const administrationProductInfoLayer = AdministrationProductInfo.layer.pipe(Layer.provide(Layer.merge(administrationScreenLayer, coreRootLayer)));

export class ProductInfoNavigation extends Context.Service<ProductInfoNavigation, Effect.Effect<ProductInfoNavigationService>>()(
  '@cloudbeaver/plugin-product-information-administration/ProductInfoNavigation',
) {
  static readonly layer = Layer.effect(
    ProductInfoNavigation,
    Effect.gen(function* makeProductInfoNavigation() {
      const administration = yield* AdministrationScreen;

      return yield* Effect.cached(Effect.map(administration, screen => new ProductInfoNavigationService(screen)));
    }),
  );
}

export const productInfoNavigationLayer = ProductInfoNavigation.layer.pipe(Layer.provide(administrationScreenLayer));

class ProductInfoLocale extends Context.Service<ProductInfoLocale, LocaleService>()('@cloudbeaver/plugin-product-information-administration/ProductInfoLocale') {
  static readonly layer = Layer.effect(ProductInfoLocale, Effect.map(Localization, localization => new LocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product-information-administration',
  effectLayer: Layer.mergeAll(
    administrationProductInfoLayer,
    productInfoNavigationLayer,
    ProductInfoLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ProductInfoService))
      .addSingleton(ProductInfoNavigationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProductInfoNavigation)), App))
      .addSingleton(ProductInfoService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationProductInfo)), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProductInfoLocale), App));
  },
});
