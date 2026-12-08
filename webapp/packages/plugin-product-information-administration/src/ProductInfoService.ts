/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable, runInAction } from 'mobx';

import {
  type AdministrationItemContentComponent,
  type AdministrationItemContentProps,
  type AdministrationItemService,
  AdministrationItemType,
  type AdministrationItemDrawerComponent,
  type IAdministrationItem,
} from '@cloudbeaver/core-administration';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { ServerLicenseStatusResource } from '@cloudbeaver/core-root';
import { type ITabInfo, type ITabInfoOptions, TabsContainer } from '@cloudbeaver/core-ui';

import { PRODUCT_INFO_ITEM } from './ProductInfoRegistration.js';

const ProductInfoDrawerItem = importLazyComponent(() => import('./ProductInfoDrawerItem.js').then(m => m.ProductInfoDrawerItem));
const ProductInfoPage = importLazyComponent(() => import('./ProductInfoPage.js').then(m => m.ProductInfoPage));

export class ProductInfoService {
  static PAGE_NAME = PRODUCT_INFO_ITEM;
  readonly tabsContainer: TabsContainer<AdministrationItemContentProps>;
  private administrationItem?: IAdministrationItem;
  private registering = false;
  private retired = false;
  private removeLegacyItem?: () => void;
  private readonly activate = action(async () => {
    if (!this.retired) {
      await this.serverLicenseStatusResource.load();
    }
  });

  constructor(
    private readonly administrationItemService: AdministrationItemService,
    private readonly serverLicenseStatusResource: ServerLicenseStatusResource,
  ) {
    this.tabsContainer = new TabsContainer('Product information administration settings');
  }

  register(Page: AdministrationItemContentComponent = ProductInfoPage, Drawer: AdministrationItemDrawerComponent = ProductInfoDrawerItem): void {
    if (this.retired || this.registering || this.administrationItem) {
      return;
    }

    this.registering = true;

    try {
      runInAction(() => {
        this.removeLegacyItem = () => {
          const item = this.administrationItemService.items.find(item => item.onActivate === this.activate);

          if (item) {
            this.administrationItemService.remove(item);
          }
        };

        const item = this.administrationItemService.create({
          name: ProductInfoService.PAGE_NAME,
          type: AdministrationItemType.Administration,
          getContentComponent: () => Page,
          getDrawerComponent: () => Drawer,
          onActivate: this.activate,
          order: 13,
        });

        this.attachProjection(item);
      });
    } catch (error) {
      try {
        this[Symbol.dispose]();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Product Information registration failed');
      }

      throw error;
    } finally {
      this.registering = false;
    }
  }

  /** The selected application Layer owns this row; the legacy tab writers only borrow it. */
  attachProjection(item: IAdministrationItem): void {
    if (this.retired || this.administrationItem || !this.administrationItemService.items.includes(item)) {
      throw new Error('Cannot attach the Product Information item');
    }

    this.administrationItem = item;
  }

  addSubItem(subItem: ITabInfoOptions<AdministrationItemContentProps>): void {
    if (!this.retired) {
      this.retainSubItem(subItem);
    }
  }

  /** Project one contribution into the existing tab and route collections. */
  retainSubItem(subItem: ITabInfoOptions<AdministrationItemContentProps>): () => void {
    const item = this.administrationItem;

    if (!item) {
      throw new Error('Product Information is not registered');
    }

    const key = subItem.key;
    // Keep the route's identity when MobX enhances the subitem array.
    const route = observable.object({ name: key });
    let tab: ITabInfo<AdministrationItemContentProps> | undefined;

    const release = () =>
      runInAction(() => {
        try {
          if (tab && this.tabsContainer.getTabInfo(key) === tab) {
            this.tabsContainer.tabInfoMap.delete(key);
          }
        } finally {
          tab = undefined;

          if (item.sub.includes(route)) {
            item.sub = item.sub.filter(entry => entry !== route);
          }
        }
      });

    return runInAction(() => {
      const previousTab = this.tabsContainer.getTabInfo(key);

      try {
        try {
          this.tabsContainer.add(subItem);
        } finally {
          const current = this.tabsContainer.getTabInfo(key);

          if (!previousTab && current?.panel === subItem.panel) {
            tab = current;
          }
        }

        item.sub = [...item.sub, route];

        return release;
      } catch (error) {
        try {
          release();
        } catch (cleanupError) {
          throw new AggregateError([error, cleanupError], 'Product Information tab registration failed');
        }

        throw error;
      }
    });
  }

  [Symbol.dispose](): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    this.administrationItem = undefined;

    runInAction(() => {
      try {
        this.removeLegacyItem?.();
      } finally {
        this.removeLegacyItem = undefined;
        this.tabsContainer.tabInfoMap.clear();
      }
    });
  }
}
