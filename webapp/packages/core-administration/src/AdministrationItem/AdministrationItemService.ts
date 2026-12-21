/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';
import { Cause, type Context, Effect, Exit } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { RouterState } from '@cloudbeaver/core-routing';

import type { AdministrationRegistry } from './AdministrationRegistry.js';
import type { AdministrationActivation } from './AdministrationActivation.js';
import {
  activateAdministrationItem,
  canActivateAdministrationItem,
  canDeactivateAdministrationItem,
  deactivateAdministrationItem,
  getAdministrationSubItem,
  type AdministrationActivationData,
} from './administrationCallbacks.js';
import { createAdministrationSignals, type AdministrationSignals } from './administrationPresentationLayer.js';
import { createAdministrationSelection, prepareAdministrationItem } from './administrationSelection.js';
import type { IAdministrationItem, IAdministrationItemOptions, IAdministrationItemSubItem } from './IAdministrationItem.js';
import type { IAdministrationItemRoute } from './IAdministrationItemRoute.js';
import { resolveAdministrationItemRoute } from './resolveAdministrationItemRoute.js';

export { filterHiddenAdministrationItem, filterOnlyActive } from './administrationSelection.js';

const alwaysActive = () => true;

async function completeActivation<A>(effect: Effect.Effect<A, unknown>, interrupted: A): Promise<A> {
  const exit = await Effect.runPromiseExit(effect);

  if (Exit.isSuccess(exit)) {
    return exit.value;
  }

  if (Cause.hasInterruptsOnly(exit.cause)) {
    return interrupted;
  }

  throw Cause.squash(exit.cause);
}

type ActivationDispatch = AdministrationActivationData & { isRouteActive: () => boolean };

@injectable()
export class AdministrationItemService {
  private legacyItems?: IAdministrationItem[];
  private readonly legacySelection = createAdministrationSelection(() => this.items);
  private legacyActivating = false;
  private legacyDeactivating = false;

  private activationTask: IExecutor<ActivationDispatch>;
  private deActivationTask: IExecutor<ActivationDispatch>;

  constructor(
    private readonly registry?: Context.Service.Shape<typeof AdministrationRegistry>,
    private readonly activation?: Context.Service.Shape<typeof AdministrationActivation>,
    private readonly signals: AdministrationSignals = createAdministrationSignals(registry, activation),
  ) {
    if (!registry) {
      this.legacyItems = [];
    }

    this.activationTask = new Executor();
    this.deActivationTask = new Executor();

    makeObservable<this, 'legacyItems' | 'legacyActivating' | 'legacyDeactivating'>(this, {
      legacyItems: registry ? false : observable,
      legacyActivating: activation ? false : observable,
      legacyDeactivating: activation ? false : observable,
    });

    this.activationTask
      .addHandler(({ isRouteActive }) => {
        if (!this.activation || isRouteActive()) {
          this.itemActivating = true;
        }
      })
      .addHandler(this.activateHandler)
      .addPostHandler(() => {
        this.itemActivating = false;
      });

    this.deActivationTask
      .addHandler(({ isRouteActive }) => {
        if (!this.activation || isRouteActive()) {
          this.itemDeactivating = true;
        }
      })
      .addHandler(this.deActivateHandler)
      .addPostHandler(() => {
        this.itemDeactivating = false;
      });
  }

  get itemActivating(): boolean {
    if (this.activation) {
      this.signals.observeActivity();
      return this.activation.getActivity('activating');
    }

    return this.legacyActivating;
  }

  set itemActivating(value: boolean) {
    if (this.activation) {
      this.activation.setActivity('activating', value);
    } else {
      this.legacyActivating = value;
    }
  }

  get itemDeactivating(): boolean {
    if (this.activation) {
      this.signals.observeActivity();
      return this.activation.getActivity('deactivating');
    }

    return this.legacyDeactivating;
  }

  set itemDeactivating(value: boolean) {
    if (this.activation) {
      this.activation.setActivity('deactivating', value);
    } else {
      this.legacyDeactivating = value;
    }
  }

  /** Ordered applications expose a membership snapshot; the rows themselves stay live. */
  get items(): IAdministrationItem[] {
    if (this.registry) {
      this.signals.observeMembership();
      return this.registry.getItems();
    }

    return this.legacyItems!;
  }

  set items(items: IAdministrationItem[]) {
    if (this.registry) {
      throw new Error('Use create or remove to change administration registrations');
    }

    this.legacyItems = items;
  }

  private get selection() {
    if (this.registry) {
      this.signals.observeMembership();
      return this.registry;
    }

    return this.legacySelection;
  }

  getUniqueItems(configurationWizard: boolean): IAdministrationItem[] {
    return this.selection.getUniqueItems(configurationWizard);
  }

  getActiveItems(configurationWizard: boolean): IAdministrationItem[] {
    return this.selection.getActiveItems(configurationWizard);
  }

  getDefaultItem(configurationWizard: boolean): string | null {
    return this.selection.getDefaultItem(configurationWizard);
  }

  getAdministrationItemRoute(state: RouterState, configurationMode = false): IAdministrationItemRoute {
    return resolveAdministrationItemRoute(state, () => this.getDefaultItem(configurationMode));
  }

  getItem(name: string, configurationWizard: boolean): IAdministrationItem | null {
    return this.selection.getItem(name, configurationWizard);
  }

  getItemSub(item: IAdministrationItem, subItem: string): IAdministrationItemSubItem | null {
    return getAdministrationSubItem(item, subItem);
  }

  create(options: IAdministrationItemOptions): IAdministrationItem {
    if (this.registry) {
      return this.registry.create(options, row => observable(row));
    }

    const items = this.legacyItems!;
    const index = items.push(prepareAdministrationItem(items, options));

    return this.items[index - 1]!;
  }

  remove(item: IAdministrationItem): void {
    if (this.registry) {
      this.registry.remove(item);
    } else {
      const items = this.legacyItems!;
      const index = items.indexOf(item);

      if (index !== -1) {
        items.splice(index, 1);
      }
    }
  }

  async activate(
    screen: IAdministrationItemRoute,
    configurationWizard: boolean,
    outside: boolean,
    outsideAdminPage: boolean,
    isRouteActive = alwaysActive,
  ): Promise<void> {
    await this.activationTask.execute({ screen, configurationWizard, outside, outsideAdminPage, isRouteActive });
  }

  async deActivate(
    screen: IAdministrationItemRoute,
    configurationWizard: boolean,
    outside: boolean,
    outsideAdminPage: boolean,
    isRouteActive = alwaysActive,
  ): Promise<void> {
    await this.deActivationTask.execute({ screen, configurationWizard, outside, outsideAdminPage, isRouteActive });
  }

  async canDeActivate(
    screen: IAdministrationItemRoute,
    toScreen: IAdministrationItemRoute | null,
    configurationWizard: boolean,
    outside: boolean,
    isRouteActive = alwaysActive,
  ): Promise<boolean> {
    const data = { screen, configurationWizard, outside };

    return await (this.activation
      ? completeActivation(this.activation.canDeactivate(data, toScreen, isRouteActive), false)
      : canDeactivateAdministrationItem(this, data, toScreen, alwaysActive));
  }

  async canActivate(
    screen: IAdministrationItemRoute,
    configurationWizard: boolean,
    outside: boolean,
    isRouteActive = alwaysActive,
  ): Promise<boolean> {
    const data = { screen, configurationWizard, outside };

    return await (this.activation
      ? completeActivation(this.activation.canActivate(data, isRouteActive), false)
      : canActivateAdministrationItem(this, data, alwaysActive));
  }

  private activateHandler: IExecutorHandler<ActivationDispatch> = data =>
    this.activation
      ? completeActivation(this.activation.activate(data, data.isRouteActive), undefined)
      : activateAdministrationItem(this, data, alwaysActive);

  private deActivateHandler: IExecutorHandler<ActivationDispatch> = data =>
    this.activation
      ? completeActivation(this.activation.deactivate(data, data.isRouteActive), undefined)
      : deactivateAdministrationItem(this, data, alwaysActive);
}
