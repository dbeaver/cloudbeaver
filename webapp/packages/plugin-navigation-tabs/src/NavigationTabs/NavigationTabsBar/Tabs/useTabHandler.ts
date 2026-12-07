/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import type { NavigationTabsService } from '../../NavigationTabsService.js';
import type { TabHandler } from '../../TabHandler.js';

export type TabHandlerSource = Pick<NavigationTabsService, 'getTabHandlerSnapshot' | 'subscribeTabHandlers'>;

export function useTabHandler(source: TabHandlerSource, handlerId: string): TabHandler {
  const getSnapshot = useCallback(() => source.getTabHandlerSnapshot(handlerId), [source, handlerId]);
  const handler = useSyncExternalStore(source.subscribeTabHandlers, getSnapshot);

  if (!handler) {
    throw new Error(`Tab Handler ${handlerId} not found`);
  }

  return handler;
}
