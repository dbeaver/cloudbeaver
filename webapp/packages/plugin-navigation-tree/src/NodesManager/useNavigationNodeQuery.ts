/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { type DBObject, type NavigationBindings, navigationBindings, type NavNode, ScopedNavigationNode } from '@cloudbeaver/core-navigation-tree';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ILoadableState } from '@cloudbeaver/core-utils';

type OpenResult = {
  readonly session: EffectSession;
  readonly navigation: NavigationBindings;
  readonly path: string;
  readonly attempt: number;
  readonly query: 'Ancestry' | 'ObjectProperties';
} & ({ readonly lease: ScopedNavigationNode } | { readonly error: Error });

export function useNavigationNodeQuery(
  navNodeId: string | null,
  query: OpenResult['query'],
): {
  readonly node: NavNode | undefined;
  readonly dbObject: DBObject | undefined;
  readonly isLoading: boolean;
  readonly isLoaded: boolean;
  readonly loader: ILoadableState;
} {
  const session = useEffectSession();
  const navigation = useAtomValue(navigationBindings);
  const [result, setResult] = useState<OpenResult>();
  const [attempt, retryOpen] = useState(0);
  const current =
    result?.session === session &&
    result.navigation === navigation &&
    result.path === navNodeId &&
    result.attempt === attempt &&
    result.query === query
      ? result
      : undefined;
  const lease = current && 'lease' in current ? current.lease : undefined;

  useEffect(() => {
    if (!session?.active || !navigation || navNodeId === null) {
      return;
    }

    const controller = new AbortController();
    let opened: ScopedNavigationNode | undefined;
    const isCurrent = () => session.active && !controller.signal.aborted && session.registry.get(navigationBindings) === navigation;

    void ScopedNavigationNode.open(session, navigation, navNodeId, query, controller.signal).then(
      lease => {
        if (!isCurrent()) {
          void lease.close();
          return;
        }

        opened = lease;
        setResult({ session, navigation, path: navNodeId, attempt, query, lease });
      },
      error => {
        if (isCurrent()) {
          setResult({ session, navigation, path: navNodeId, attempt, query, error: error instanceof Error ? error : new Error(String(error)) });
        }
      },
    );

    return () => {
      controller.abort();
      void opened?.close();
    };
  }, [attempt, navigation, navNodeId, query, session]);

  const subscribe = useCallback((listener: () => void) => lease?.subscribe(listener) ?? (() => {}), [lease]);
  const resultSnapshot = useSyncExternalStore(subscribe, () => lease?.getSnapshot());
  const view = useMemo(() => ScopedNavigationNode.present(resultSnapshot), [resultSnapshot]);
  const exception = current && 'error' in current ? current.error : view.exception;
  const isLoading = navNodeId !== null && exception === null && view.waiting;
  const isLoaded = query === 'Ancestry' ? view.node !== undefined : view.object !== undefined;

  function reload() {
    if (lease) {
      void lease.retry().catch(() => {});
    } else {
      retryOpen(attempt => attempt + 1);
    }
  }

  return {
    node: view.node,
    dbObject: view.object,
    isLoading,
    isLoaded,
    loader: { exception, isLoading: () => isLoading, isLoaded: () => isLoaded, isError: () => exception !== null, load: reload, reload },
  };
}
