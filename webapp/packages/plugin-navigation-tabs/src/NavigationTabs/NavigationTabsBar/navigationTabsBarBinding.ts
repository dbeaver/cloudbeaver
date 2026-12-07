/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import type { ITab } from '../ITab.js';
import type { NavigationTabsService } from '../NavigationTabsService.js';
import type { NavigationTabsSettingsService } from '../NavigationTabsSettingsService.js';

interface NavigationTabsBarEntry {
  readonly tabId: string;
  readonly tab: ITab;
  readonly handlerId: string;
}

interface NavigationTabsBarSnapshot {
  readonly tabIds: string[];
  readonly tabs: NavigationTabsBarEntry[];
  readonly currentTabId: string | null;
  readonly hasMultipleRows: boolean;
}

const emptySnapshot: NavigationTabsBarSnapshot = { tabIds: [], tabs: [], currentTabId: null, hasMultipleRows: false };

export interface INavigationTabsBarBinding {
  readonly navigationTabsService: NavigationTabsService;
  readonly onUserChange: UserInfoResource['onUserChange'];
  readonly getSnapshot: () => NavigationTabsBarSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly getRestoring: () => boolean;
  readonly subscribeRestoring: (listener: () => void) => () => void;
  readonly restoreTabs: () => Promise<void>;
}

function sameEntry(left: NavigationTabsBarEntry, right: NavigationTabsBarEntry): boolean {
  return left.tabId === right.tabId && left.tab === right.tab && left.handlerId === right.handlerId;
}

export function bindNavigationTabsBar(
  onUserChange: UserInfoResource['onUserChange'],
  navigationTabsService: NavigationTabsService,
  settings: NavigationTabsSettingsService,
): INavigationTabsBarBinding {
  let snapshot = emptySnapshot;
  const restoring = AtomRef.make(false);

  const getSnapshot = (): NavigationTabsBarSnapshot => {
    const tabIds = navigationTabsService.tabIdList;

    if (tabIds.length === 0) {
      snapshot = emptySnapshot;
      return snapshot;
    }

    const tabs = tabIds.map(tabId => {
      const tab = navigationTabsService.getTab(tabId);

      if (!tab) {
        throw new Error(`Tab ${tabId} not found`);
      }

      return { tab, tabId, handlerId: tab.handlerId };
    });

    const currentTabId = navigationTabsService.currentTabId;
    const hasMultipleRows = settings.hasMultipleRows;

    if (
      snapshot.currentTabId !== currentTabId ||
      snapshot.hasMultipleRows !== hasMultipleRows ||
      !isArraysEqual(snapshot.tabs, tabs, sameEntry, true)
    ) {
      snapshot = { tabIds, tabs, currentTabId, hasMultipleRows };
    }

    return snapshot;
  };

  const subscribe = (listener: () => void): (() => void) => {
    let active = true;
    let queued = false;
    let previous = getSnapshot();

    const invalidate = () => {
      if (!active || queued) {
        return;
      }

      queued = true;
      queueMicrotask(() => {
        queued = false;

        if (!active) {
          return;
        }

        const next = getSnapshot();

        if (previous !== next) {
          previous = next;
          listener();
        }
      });
    };

    const releaseTabs = navigationTabsService.subscribeTabView(invalidate);
    const releaseSettings = settings.subscribeMultipleRows(invalidate);

    return () => {
      active = false;
      releaseSettings();
      releaseTabs();
    };
  };

  return {
    navigationTabsService,
    onUserChange,
    getSnapshot,
    subscribe,
    getRestoring: () => restoring.value,
    subscribeRestoring: listener => restoring.subscribe(listener),
    restoreTabs: async () => {
      restoring.set(true);

      try {
        await navigationTabsService.restoreTabs();
      } finally {
        restoring.set(false);
      }
    },
  };
}
