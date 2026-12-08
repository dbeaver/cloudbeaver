/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { createAtom } from 'mobx';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { RouterState } from '@cloudbeaver/core-routing';

import type { AdministrationItemLookup } from './acquireAdministrationItemLookup.js';
import { AdministrationActivation } from './AdministrationActivation.js';
import { getAdministrationSubItem } from './administrationCallbacks.js';
import { AdministrationRegistry } from './AdministrationRegistry.js';
import type { IAdministrationItem } from './IAdministrationItem.js';
import { resolveAdministrationItemRoute } from './resolveAdministrationItemRoute.js';

export type AdministrationSignals = {
  observeMembership(): void;
  observeActivity(): void;
};

export function createAdministrationSignals(
  registry?: Pick<Context.Service.Shape<typeof AdministrationRegistry>, 'subscribe'>,
  activation?: Pick<Context.Service.Shape<typeof AdministrationActivation>, 'subscribe'>,
): AdministrationSignals {
  const membership = createAtom('Administration registry membership');
  const activity = createAtom('Administration activation');

  registry?.subscribe(() => membership.reportChanged());
  activation?.subscribe(() => activity.reportChanged());

  return {
    observeMembership: () => membership.reportObserved(),
    observeActivity: () => activity.reportObserved(),
  };
}

type AdministrationItemContent = AdministrationItemLookup & {
  readonly itemActivating: boolean;
  getItemSub: typeof getAdministrationSubItem;
};

type AdministrationDrawerItems = {
  readonly items: IAdministrationItem[];
  getActiveItems(configurationWizard: boolean): IAdministrationItem[];
};

export class AdministrationPresentation extends Context.Service<AdministrationPresentation>()('cloudbeaver/AdministrationPresentation', {
  make: Effect.gen(function* makeAdministrationPresentation() {
    const registry = yield* AdministrationRegistry;
    const activation = yield* AdministrationActivation;
    const signals = createAdministrationSignals(registry, activation);

    function getItem(name: string, configurationWizard: boolean): IAdministrationItem | null {
      signals.observeMembership();
      return registry.getItem(name, configurationWizard);
    }

    function readUniqueWizardItems(): IAdministrationItem[] {
      signals.observeMembership();
      return registry.getUniqueItems(true);
    }

    const navigationItems = {
      getItem,
      getAdministrationItemRoute: (state: RouterState, configurationMode = false) =>
        resolveAdministrationItemRoute(state, () => {
          signals.observeMembership();
          return registry.getDefaultItem(configurationMode);
        }),
    };

    const drawerItems: AdministrationDrawerItems = {
      // Only-active arbitration and loader collection use raw registration order, including hidden rows.
      get items() {
        signals.observeMembership();
        return registry.getItems();
      },
      getActiveItems(configurationWizard) {
        signals.observeMembership();
        return registry.getActiveItems(configurationWizard);
      },
    };

    const itemContent: AdministrationItemContent = {
      getItem,
      get itemActivating() {
        signals.observeActivity();
        return activation.getActivity('activating');
      },
      getItemSub: getAdministrationSubItem,
    };

    return { signals, drawerItems, itemContent, navigationItems, readUniqueWizardItems };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export const administrationLayer = AdministrationPresentation.layer.pipe(
  Layer.provideMerge(AdministrationActivation.layer.pipe(Layer.provideMerge(AdministrationRegistry.layer))),
);

export function acquireAdministrationDrawerItems(registration: ApplicationRegistration): AdministrationDrawerItems {
  return Context.get(registration.acquire(administrationLayer, Context.empty()), AdministrationPresentation).drawerItems;
}

export function acquireAdministrationItemContent(registration: ApplicationRegistration): AdministrationItemContent {
  return Context.get(registration.acquire(administrationLayer, Context.empty()), AdministrationPresentation).itemContent;
}
