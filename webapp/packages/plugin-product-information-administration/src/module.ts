/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import { AdministrationItemService } from '@cloudbeaver/core-administration';
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ServerLicenseStatusResource } from '@cloudbeaver/core-root';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { ProductInfoRegistration } from './ProductInfoRegistration.js';
import { registerLocale } from './LocaleService.js';
import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';
import { ProductInfoService } from './ProductInfoService.js';
import { prepareProductInfoProjection } from './registerProductInfo.js';

class ProductInfoScreen extends Context.Service<ProductInfoScreen, NonNullable<ReturnType<typeof acquireAdministrationScreen>>>()(
  'cloudbeaver/ProductInfoScreen',
) {}

class ProductInformation extends Context.Service<ProductInformation>()('cloudbeaver/ProductInformation', {
  make: Effect.gen(function* acquireInformation() {
    const { service, screen, registration } = yield* ProductInfoScreen;
    const { license, status, features } = yield* ProductServer;
    const { application, localization, expiry } = yield* ProductSession;
    const navigation = new ProductInfoNavigationService(screen);
    const tabs = new ProductInfoService(service, status);
    const publish = yield* prepareProductInfoProjection(service, navigation, license, localization, tabs, application);

    return { publish, navigation, expiry, registration, features, application, localization };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(ProductInfoRegistration.layer));
}

export function acquireProductInformation(services?: ApplicationServices): ProductInformation['Service'] | undefined {
  const admin = acquireAdministrationScreen(services);

  if (!services || !admin) {
    return undefined;
  }

  const inputs = Context.make(ProductInfoScreen, admin).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
  );

  return Context.get(admin.registration.acquire(ProductInformation.layer, inputs), ProductInformation);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product-information-administration',

  configure: (
    serviceCollection,
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireProductInformation(services);

    if (owned && registerAfterBootstrap && registerBootstrapSlot) {
      serviceCollection.addTransient(ProductInfoNavigationService, value(owned.navigation)).addTransient(ProductInfoService, owned.publish);
      registerBootstrapSlot(registerLocale);
      registerAfterBootstrap(() => {
        owned.publish();
      });

      return;
    }

    serviceCollection
      .addSingleton(Dependency, proxy(ProductInfoService))
      .addSingleton(ProductInfoNavigationService)
      .addSingleton(ProductInfoService, provider => {
        const service = new ProductInfoService(provider.getService(AdministrationItemService), provider.getService(ServerLicenseStatusResource));
        service.register();

        return service;
      })
      .addSingleton(Bootstrap, registerLocale);
  },
});
