/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useMemo } from 'react';

import { type NavNode, navigationEntityByUri, navigationNodeWaiting, toLegacyNavigationEntity } from '@cloudbeaver/core-navigation-tree';

interface IUseNodeHook {
  navNodeId: string;
  node: NavNode | undefined;
  isLoading: () => boolean;
  isLoaded: () => boolean;
  isOutdated: () => boolean;
}

export function useNode(navNodeId: string): IUseNodeHook {
  const entity = useAtomValue(navigationEntityByUri(navNodeId));
  const waiting = useAtomValue(navigationNodeWaiting(navNodeId));
  const node = useMemo(() => toLegacyNavigationEntity(entity), [entity]);

  return {
    navNodeId,
    node,
    isLoading: () => waiting,
    isLoaded: () => node !== undefined,
    isOutdated: () => entity?.base?.stale !== false || entity.parent?.stale === true,
  };
}
