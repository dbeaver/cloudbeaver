/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { useService } from '@cloudbeaver/core-di';
import {
  type DBObject,
  type NavigationBindings,
  navigationBindings,
  NavTreeSettingsService,
  openNavigationObjectWindow,
  type ScopedNavigationBranch,
  toLegacyDatabaseObject,
} from '@cloudbeaver/core-navigation-tree';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { NavNodeViewService } from '@cloudbeaver/plugin-navigation-tree';

type Listing = {
  readonly session: EffectSession;
  readonly navigation: NavigationBindings;
  readonly nodeId: string;
  readonly attempt: number;
} & ({ readonly window: ScopedNavigationBranch } | { readonly error: Error });

export function useObjectListing(
  nodeId: string,
  nodeType?: string,
): {
  readonly objects: DBObject[];
  readonly hasNextPage: boolean;
  readonly loadMore: () => void;
  readonly loader: ILoadableState;
} {
  const navTreeSettingsService = useService(NavTreeSettingsService);
  const navNodeViewService = useService(NavNodeViewService);
  const session = useEffectSession();
  const navigation = useAtomValue(navigationBindings);
  const [result, setResult] = useState<Listing>();
  const [attempt, setAttempt] = useState(0);
  const current =
    result?.session === session && result.navigation === navigation && result.nodeId === nodeId && result.attempt === attempt ? result : undefined;
  const window = current && 'window' in current ? current.window : undefined;

  useEffect(() => {
    if (!session?.active || !navigation) {
      return;
    }

    const controller = new AbortController();
    const isCurrent = () => session.active && !controller.signal.aborted && session.registry.get(navigationBindings) === navigation;
    let opened: ScopedNavigationBranch | undefined;

    void openNavigationObjectWindow(session, navigation, nodeId, navTreeSettingsService.childrenLimit, controller.signal).then(
      next => {
        if (!isCurrent()) {
          void next.close();
          return;
        }

        opened = next;
        setResult({ session, navigation, nodeId, attempt, window: next });
      },
      cause => {
        if (isCurrent()) {
          setResult({ session, navigation, nodeId, attempt, error: cause instanceof Error ? cause : new Error(String(cause)) });
        }
      },
    );

    return () => {
      controller.abort();
      void opened?.close();
    };
  }, [attempt, navigation, navTreeSettingsService, nodeId, session]);

  const subscribe = useCallback((listener: () => void) => window?.subscribe(listener) ?? (() => {}), [window]);
  const view = useSyncExternalStore(subscribe, () => window?.view);
  const error = (current && 'error' in current ? current.error : window?.error) ?? null;
  const hasNextPage = view !== undefined && !view.complete;
  const { objects, duplicates } = useMemo(() => {
    const rows = view?.objectRows ?? [];
    const { nodes, duplicates } = navNodeViewService.filterDuplicates(rows.map(row => row.uri));

    return {
      objects: rows.filter(row => nodes.has(row.uri) && (nodeType === undefined || row.nodeType === nodeType)).map(toLegacyDatabaseObject),
      duplicates,
    };
  }, [navNodeViewService, nodeType, view?.objectRows]);

  useEffect(() => {
    navNodeViewService.logDuplicates(nodeId, Array.from(duplicates));
  }, [duplicates, navNodeViewService, nodeId]);

  function reload() {
    if (window?.active) {
      void (window.error ? window.retry() : window.refresh()).catch(() => {});
    } else {
      setAttempt(attempt => attempt + 1);
    }
  }

  function loadMore() {
    const current = window?.view;

    if (current && !current.waiting && !current.stale && !current.failure && !current.complete) {
      void window?.loadMore().catch(() => {});
    }
  }

  return {
    objects,
    hasNextPage,
    loadMore,
    loader: {
      exception: error,
      isLoading: () => error === null && (!view || view.waiting),
      isLoaded: () => view?.generation != null,
      isError: () => error !== null,
      load: reload,
      reload,
    },
  };
}
