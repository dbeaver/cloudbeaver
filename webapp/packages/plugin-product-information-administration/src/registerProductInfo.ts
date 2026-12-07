/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, runInAction } from 'mobx';
import { Context, Effect, Layer } from 'effect';

import { type AdministrationItemDrawerComponent, AdministrationItemService, type IAdministrationItem } from '@cloudbeaver/core-administration';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ServerLicenseBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/ServerLicenseBootstrap.js';

import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';
import { ProductInfoRegistration } from './ProductInfoRegistration.js';
import type { ProductInfoService } from './ProductInfoService.js';

export function prepareProductInfoProjection(registration: ApplicationRegistration): (provider: IServiceProvider, tabs: ProductInfoService) => void {
  let project: ((provider: IServiceProvider, tabs: ProductInfoService) => void) | undefined;
  let release: (() => void) | undefined;

  const prepare = Effect.gen(function* prepareProjection() {
    const productInfo = yield* ProductInfoRegistration;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        project = undefined;
        release?.();
      }),
    );

    project = (provider, tabs) => {
      const items = provider.getService(AdministrationItemService);
      const navigation = provider.getService(ProductInfoNavigationService);
      const license = provider.getService(ServerLicenseBootstrap);
      const localization = provider.getService(LocalizationService);
      let item: IAdministrationItem | undefined;

      const Page = importLazyComponent(() =>
        import('./ProductInfoPage.js').then(m =>
          m.createProductInfoPage(() => ({
            tabs: tabs.tabsContainer,
            translate: localization.translate,
            navigateToSub: sub => {
              if (item) {
                navigation.navigateToSub({ sub });
              }
            },
          })),
        ),
      );

      const Drawer = importLazyComponent<AdministrationItemDrawerComponent>(() =>
        import('./bindProductInfoDrawerItem.js').then(m => m.bindProductInfoDrawerItem(provider)),
      );

      // Keep the callback identity through MobX conversion, including a partial create() failure.
      const activate = action(async function activateProductInfo() {
        if (item) {
          const read = license.capture();
          const loadLicense = Effect.asVoid(Effect.tryPromise({ try: signal => read.run(signal), catch: cause => cause }));

          await Effect.runPromise(productInfo.activate(loadLicense));
        }
      });

      release = () => {
        const published = item;
        item = undefined;
        release = undefined;

        runInAction(() => {
          try {
            const index = published ? items.items.indexOf(published) : items.items.findIndex(item => item.onActivate === activate);

            if (index !== -1) {
              items.items.splice(index, 1);
            }
          } finally {
            tabs[Symbol.dispose]();
          }
        });
      };

      try {
        runInAction(() => {
          item = items.create({
            ...productInfo.item,
            getDrawerComponent: () => Drawer,
            getContentComponent: () => Page,
            onActivate: activate,
          });

          tabs.attachProjection(item);
        });
      } catch (error) {
        try {
          release?.();
        } catch (cleanupError) {
          throw new AggregateError([error, cleanupError], 'Product Information projection failed');
        }

        throw error;
      }
    };
  });

  registration.acquire(Layer.effectDiscard(prepare).pipe(Layer.provide(ProductInfoRegistration.layer)), Context.empty());

  return (provider, tabs) => {
    if (!project || release) {
      throw new Error('Product Information projection is not available');
    }

    project(provider, tabs);
  };
}
