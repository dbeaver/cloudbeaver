/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import { useService } from '@cloudbeaver/core-di';

import type { ITab } from '../../ITab.js';
import { NavigationTabsService } from '../../NavigationTabsService.js';

export function useTab(tabId: string): ITab {
  const navigationTabsService = useService(NavigationTabsService);
  const getSnapshot = useCallback(() => navigationTabsService.getTab(tabId), [navigationTabsService, tabId]);
  const tab = useSyncExternalStore(navigationTabsService.subscribeTabRecords, getSnapshot, getSnapshot);

  if (!tab) {
    throw new Error(`Tab ${tabId} not found`);
  }

  return tab;
}

export function useTabDraft<T>(tabs: Pick<NavigationTabsService, 'subscribeTabRecords'>, tab: ITab<T>): T {
  const getSnapshot = useCallback(() => tab.handlerState, [tab]);

  return useSyncExternalStore(tabs.subscribeTabRecords, getSnapshot, getSnapshot);
}
