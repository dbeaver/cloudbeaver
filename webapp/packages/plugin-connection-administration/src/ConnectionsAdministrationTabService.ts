/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement, Fragment } from 'react';

import {
  AdministrationSkeleton,
  AdministrationItemService,
  type AdministrationItemSubCanActivateEvent,
  type AdministrationItemSubEvent,
  type AdministrationItemContentProps,
  type IAdministrationItem,
} from '@cloudbeaver/core-administration';
import { AdministrationPageNavigation } from '@cloudbeaver/core-administration/loading';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { TabsContainer, type ITabInfoOptions } from '@cloudbeaver/core-ui';

import { ADMINISTRATION_CONNECTIONS_ITEM } from './ADMINISTRATION_CONNECTIONS_ITEM.js';

const ConnectionsAdministration = importLazyComponent(() => import('./ConnectionsAdministration.js').then(m => m.ConnectionsAdministration));

const ConnectionsDrawerItem = importLazyComponent(() => import('./ConnectionsDrawerItem.js').then(m => m.ConnectionsDrawerItem));

export interface IConnectionsTabOptions extends ITabInfoOptions<AdministrationItemContentProps> {
  onActivate?: AdministrationItemSubEvent;
  onDeActivate?: AdministrationItemSubEvent;
  canActivate?: AdministrationItemSubCanActivateEvent;
  canDeActivate?: AdministrationItemSubCanActivateEvent;
}

@injectable(() => [AdministrationItemService])
export class ConnectionsAdministrationTabService {
  readonly tabsContainer: TabsContainer<AdministrationItemContentProps>;

  private item!: IAdministrationItem;

  constructor(private readonly administrationItemService: AdministrationItemService) {
    this.tabsContainer = new TabsContainer('Connections administration tabs');
  }

  addSubTab({ onActivate, onDeActivate, canActivate, canDeActivate, ...tabInfo }: IConnectionsTabOptions): void {
    this.tabsContainer.add(tabInfo);

    if (!this.item.sub.some(sub => sub.name === tabInfo.key)) {
      this.item.sub.push({ name: tabInfo.key, onActivate, onDeActivate, canActivate, canDeActivate });
    }

    this.item.defaultSub ??= tabInfo.key;
  }

  createRootTab(): void {
    this.item = this.administrationItemService.create({
      name: ADMINISTRATION_CONNECTIONS_ITEM,
      order: 7,
      isHidden: () => this.item.sub.length === 0,
      getContentComponent: () => ConnectionsAdministration,
      getLoadingSlot: sub => {
        const loadingSlot = sub && this.tabsContainer.getTabInfo(sub)?.loadingSlot;

        if (!loadingSlot) {
          return null;
        }

        return createElement(
          Fragment,
          null,
          createElement(AdministrationPageNavigation, null, createElement(AdministrationSkeleton, { className: 'tw:h-11 tw:w-44' })),
          loadingSlot,
        );
      },
      getDrawerComponent: () => ConnectionsDrawerItem,
    });
  }
}
