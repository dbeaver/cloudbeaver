/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ScreenRegistry } from '@cloudbeaver/core-routing';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import type { AdministrationRegistry } from '../AdministrationItem/AdministrationRegistry.js';
import type { AdministrationScreenService } from './AdministrationScreenService.js';

export type AdministrationRouteChangeItems = Pick<Context.Service.Shape<typeof AdministrationRegistry>, 'getUniqueItems' | 'getItem'>;

interface IAdministrationScreenRouteAccess {
  readonly screen: Pick<AdministrationScreenService, 'isConfigurationMode' | 'activeScreen' | 'isAdministrationPageActive' | 'navigateToRoot'>;
  readonly items: AdministrationRouteChangeItems;
  readonly loadConfiguration: () => Promise<unknown>;
  readonly isRouterActive: () => boolean;
}

export class AdministrationScreenRouteInputs extends Context.Service<AdministrationScreenRouteInputs, IAdministrationScreenRouteAccess>()(
  'cloudbeaver/AdministrationScreenRouteInputs',
) {}

export const administrationScreenRouteLayer = Layer.effectDiscard(
  Effect.gen(function* registerAdministrationScreenRoute() {
    const screens = yield* ScreenRegistry;
    const inputs = yield* AdministrationScreenRouteInputs;
    let attached = true;
    const onRouteChange = createAdministrationScreenRouteHandler(inputs, () => attached && screens.active);

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        screens.routeChange.addHandler(onRouteChange);
      }),
      () =>
        Effect.sync(() => {
          attached = false;
          screens.routeChange.removeHandler(onRouteChange);
        }),
    );
  }),
);

export function createAdministrationScreenRouteHandler(
  { screen, items, loadConfiguration, isRouterActive }: IAdministrationScreenRouteAccess,
  isAttached: () => boolean = () => true,
): () => Promise<void> {
  return async function onRouteChange() {
    if (!isAttached()) {
      return;
    }

    await loadConfiguration();

    if (!isAttached() || !isRouterActive()) {
      return;
    }

    const uniqueItems = items.getUniqueItems(screen.isConfigurationMode);
    const item = uniqueItems.find(i => i.name === screen.activeScreen?.item);

    if (!screen.isAdministrationPageActive) {
      return;
    }

    if (!screen.activeScreen || !item) {
      screen.navigateToRoot();
      return;
    }

    const loaders = [item]
      .map(loader => loader?.getLoader?.())
      .filter(isNotNullDefined)
      .flat();

    for (const loader of loaders) {
      if (!isAttached() || !isRouterActive()) {
        return;
      }

      if (loader.isError()) {
        continue;
      }

      if (!loader.isLoaded() || loader.isOutdated?.() === true) {
        try {
          await loader.load();
        } catch {}
      }
    }

    if (!isAttached() || !isRouterActive()) {
      return;
    }

    const loadedItem = items.getItem(screen.activeScreen.item, screen.isConfigurationMode);

    if (!loadedItem) {
      screen.navigateToRoot();
    }
  };
}
