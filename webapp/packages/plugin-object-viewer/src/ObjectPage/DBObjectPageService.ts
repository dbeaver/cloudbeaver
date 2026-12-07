/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import type { ITab } from '@cloudbeaver/plugin-navigation-tabs';

import type { IObjectViewerTabState } from '../IObjectViewerTabState.js';
import { ObjectPage, type ObjectPageCallback, type ObjectPageOptions } from './ObjectPage.js';
import { mutateStandaloneObjectPageTab, type ObjectPageTabMutation } from './ObjectPageTabMutation.js';

export class DBObjectPageService {
  pages = new Map<string, ObjectPage<any>>();

  constructor(private readonly mutateTab: ObjectPageTabMutation = mutateStandaloneObjectPageTab) {
    makeObservable(this, {
      pages: observable,
      orderedPages: computed,
      register: action,
      selectPage: action.bound,
    });
  }

  get orderedPages(): Array<ObjectPage<any>> {
    return Array.from(this.pages.values()).sort(this.comparePages.bind(this));
  }

  register<T>(options: ObjectPageOptions<T>): ObjectPage<T> {
    const objectPage = new ObjectPage(options, this.mutateTab);
    this.pages.set(options.key, objectPage);

    return objectPage;
  }

  getPage<T>(pageId: string): ObjectPage<T> | undefined {
    return this.pages.get(pageId);
  }

  getPageState<T>(tab: ITab<IObjectViewerTabState>, page: ObjectPage<T> | string): T | undefined {
    const pageKey = typeof page === 'string' ? page : page.key;

    return tab.handlerState.pagesState[pageKey];
  }

  canSwitchPage(currentPage: ObjectPage<any>, page: ObjectPage<any>): boolean {
    if ((currentPage.priority || 0) < page.priority) {
      return true;
    }

    return false;
  }

  trySwitchPage<T>(tab: ITab<IObjectViewerTabState>, page: ObjectPage<T>, state?: T): boolean {
    const currentPage = this.getPage(tab.handlerState.pageId);

    const canSwitch = !currentPage || this.canSwitchPage(currentPage, page);

    return canSwitch && this.applyPageSelection(tab, page, state);
  }

  selectPage<T>(tab: ITab<IObjectViewerTabState>, page: ObjectPage<T>, state?: T): void {
    this.applyPageSelection(tab, page, state);
  }

  private applyPageSelection<T>(tab: ITab<IObjectViewerTabState>, page: ObjectPage<T>, state?: T): boolean {
    return this.mutateTab(tab, current => {
      current.handlerState.pageId = page.key;

      if (state !== undefined) {
        current.handlerState.pagesState[page.key] = state;
      }

      this.callHandlerCallback(current, page => page.onSelect);
    });
  }

  async restorePages(tab: ITab<IObjectViewerTabState>, isCurrent = () => true): Promise<boolean> {
    for (const page of this.pages.values()) {
      if (!isCurrent() || (page.onRestore && !(await page.onRestore(tab, this.getPageState(tab, page))))) {
        return false;
      }
    }

    return isCurrent();
  }

  async canClosePages(tab: ITab<IObjectViewerTabState>, isCurrent = () => true): Promise<boolean> {
    for (const page of this.pages.values()) {
      if (!isCurrent()) {
        return false;
      }

      const state = await page.canClose?.(tab, this.getPageState(tab, page));

      if (state === false) {
        return false;
      }
    }

    return isCurrent();
  }

  async closePages(tab: ITab<IObjectViewerTabState>) {
    await this.callHandlerCallback(tab, page => page.onClose);
  }

  private async callHandlerCallback<T>(tab: ITab<IObjectViewerTabState>, selector: (page: ObjectPage<T>) => ObjectPageCallback<T> | undefined) {
    for (const page of this.pages.values()) {
      const callback = selector(page);

      if (callback) {
        callback.call(page, tab, this.getPageState(tab, page));
      }
    }
  }

  private comparePages(pageA: ObjectPage, pageB: ObjectPage) {
    return this.getPageOrder(pageA) - this.getPageOrder(pageB);
  }

  private getPageOrder(page: ObjectPage) {
    // TODO: can be configurable later
    return page.order || Number.MAX_SAFE_INTEGER;
  }
}
