/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { navigationListings, ROOT_NODE_PATH, type NavigationListingDirectory, type ScopedNavigationBranch } from '@cloudbeaver/core-navigation-tree';

interface Hook {
  directory: NavigationListingDirectory | undefined;
  listing: ScopedNavigationBranch | undefined;
  view: ScopedNavigationBranch['view'];
  children: string[] | undefined;
  exception: Error | null;
  isLoaded: () => boolean;
  isLoading: () => boolean;
  isOutdated: () => boolean;
}

export function useChildren(navNodeId = ROOT_NODE_PATH): Hook {
  const directory = useAtomValue(navigationListings);
  const subscribe = useCallback((listener: () => void) => directory?.subscribePath(navNodeId, listener) ?? (() => {}), [directory, navNodeId]);
  const listing = useSyncExternalStore(subscribe, () => directory?.get(navNodeId));
  const view = useSyncExternalStore(subscribe, () => directory?.get(navNodeId)?.view);
  const opening = useSyncExternalStore(subscribe, () => directory?.isOpening(navNodeId) ?? false);
  const exception = useMemo(() => (view?.failure ? (listing?.error ?? null) : null), [listing, view]);
  const children = useMemo(() => (view?.generation != null ? view.display.map(item => item.node.uri) : undefined), [view]);

  return {
    directory,
    listing,
    view,
    children,
    exception,
    isLoaded: () => view?.generation != null,
    isLoading: () => opening || view?.waiting === true,
    isOutdated: () => !view || view.stale,
  };
}
