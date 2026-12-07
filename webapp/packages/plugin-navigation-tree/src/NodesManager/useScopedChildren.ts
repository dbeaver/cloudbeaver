/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useState } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { type NavigationListingDirectory, navigationListings, NavigationReadDenied } from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import { NavigationTreeService } from '../NavigationTree/NavigationTreeService.js';
import { useChildren } from './useChildren.js';

export function useScopedChildren(nodeId: string): ReturnType<typeof useChildren> & {
  readonly loader: ILoadableState;
} {
  const navigation = useService(NavigationTreeService);
  const session = useEffectSession();
  const children = useChildren(nodeId);
  const { directory, listing } = children;
  const [attempt, retryOpen] = useState(0);
  const [result, setResult] = useState<{ directory: NavigationListingDirectory; nodeId: string; attempt: number; error: Error | null }>();
  const settled = result?.directory === directory && result?.nodeId === nodeId && result?.attempt === attempt ? result : undefined;

  useEffect(() => {
    if (!session || !directory) {
      return;
    }

    const owner = Symbol();
    let mounted = true;
    const current = () => mounted && session.active && session.registry.get(navigationListings) === directory;

    void navigation.loadTreeBranch(nodeId, false, owner, current).then(
      opened => {
        if (current()) {
          setResult({ directory, nodeId, attempt, error: opened ? null : new NavigationReadDenied({ nodePath: nodeId, reason: 'Interrupted' }) });
        }
      },
      (cause: unknown) => {
        if (current()) {
          setResult({ directory, nodeId, attempt, error: cause instanceof Error ? cause : new Error(String(cause)) });
        }
      },
    );

    return () => {
      mounted = false;
      directory.release(nodeId, false, undefined, owner);
    };
  }, [attempt, directory, navigation, nodeId, session]);

  const exception = children.exception ?? (listing ? null : (settled?.error ?? null));

  function reload() {
    if (listing?.active) {
      void (listing.error ? listing.retry() : listing.refresh()).catch(() => {});
    } else {
      retryOpen(attempt => attempt + 1);
    }
  }

  return {
    ...children,
    loader: {
      exception,
      isLoading: () => !exception && (children.isLoading() || (!listing && !settled)),
      isLoaded: children.isLoaded,
      isError: () => exception !== null,
      load: reload,
      reload,
    },
  };
}
