/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';

import { useExecutor } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { type NavigationListingDirectory, navigationListings, type ScopedNavigationBranch } from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { IElementsTree } from './ElementsTree/useElementsTree.js';
import { NavigationTreeService } from './NavigationTreeService.js';
import { useNavigationSnapshotReader } from '../NodesManager/useNavigationSnapshotReader.js';

const emptyRevision = () => 0;

export function useNavigationTreeBranches(
  root: string,
  admit?: () => Promise<boolean>,
): {
  readonly tree: React.RefObject<IElementsTree | null>;
  readonly loadChildren: (nodeId: string, manual: boolean, isCurrent?: () => boolean) => Promise<boolean>;
  readonly getListing: (nodeId: string) => ScopedNavigationBranch | undefined;
  readonly getChildren: (nodeId: string) => string[] | undefined;
  readonly releaseBranch: (nodeId?: string) => void;
} {
  const tree = useRef<IElementsTree>(null);
  const branches = useNavigationBranchLoader(admit);
  const nodes = useNavigationSnapshotReader();
  const navigation = useService(NavigationTreeService);
  const notifications = useService(NotificationService);

  function releaseBranch(nodeId?: string) {
    const receiver = tree.current;
    const visibleRoot = receiver?.root ?? root;
    const parents = nodes.getParents(visibleRoot);

    branches.release(
      nodeId,
      path =>
        path === root ||
        path === visibleRoot ||
        parents.includes(path) ||
        (nodeId === undefined && receiver?.isNodeExpandable(path) === false && receiver.isNodeExpanded(path, true)),
    );
  }

  useExecutor({
    executor: navigation.showNodeExecutor,
    handlers: [
      data => {
        const receiver = tree.current;

        if (receiver && data.path.includes(root)) {
          const current = () => tree.current === receiver && (data.isCurrent?.() ?? true);
          const work = receiver.show(data.id, data.path, current).catch((error: unknown) => {
            if (current()) {
              notifications.logException(error instanceof Error ? error : new Error(String(error)));
            }
          });

          data.track?.(work);
        }
      },
    ],
  });

  return { tree, loadChildren: branches.loadChildren, getListing: branches.getListing, getChildren: branches.getChildren, releaseBranch };
}

export function useNavigationBranchLoader(admit?: () => Promise<boolean>): {
  readonly captureCurrent: () => () => boolean;
  readonly loadChildren: (nodeId: string, manual: boolean, isCurrent?: () => boolean) => Promise<boolean>;
  readonly getListing: (nodeId: string) => ScopedNavigationBranch | undefined;
  readonly getChildren: (nodeId: string) => string[] | undefined;
  readonly release: (nodeId?: string, keep?: (path: string) => boolean) => void;
} {
  const navigationTreeService = useService(NavigationTreeService);
  const session = useEffectSession();
  const directory = useAtomValue(navigationListings);
  const subscribe = useCallback((listener: () => void) => directory?.subscribe(listener) ?? (() => {}), [directory]);
  const revision = useSyncExternalStore(subscribe, directory?.getRevision ?? emptyRevision);
  const lifetime = useRef<{ directory: NavigationListingDirectory; owner: symbol } | null>(null);

  useLayoutEffect(() => {
    if (!directory) {
      return;
    }

    const owner = Symbol();
    lifetime.current = { directory, owner };

    return () => {
      lifetime.current = null;
      directory.release(undefined, true, undefined, owner);
    };
  }, [directory, session]);

  const captureCurrent = useCallback(() => {
    const owner = lifetime.current;

    return () =>
      owner !== null &&
      owner.directory === directory &&
      lifetime.current === owner &&
      session?.active === true &&
      session.registry.get(navigationListings) === directory;
  }, [directory, session]);

  const loadChildren = useCallback(
    async (id: string, manual: boolean, isCurrent?: () => boolean) => {
      const captured = lifetime.current;
      const mounted = captureCurrent();
      const current = () => mounted() && (isCurrent?.() ?? true);

      if (!captured || !current() || (admit && !(await admit())) || !current()) {
        return false;
      }

      return await navigationTreeService.loadTreeBranch(id, manual, captured.owner, current);
    },
    [admit, captureCurrent, navigationTreeService],
  );

  const release = useCallback((nodeId?: string, keep?: (path: string) => boolean) => {
    const captured = lifetime.current;

    if (captured) {
      captured.directory.release(nodeId, true, keep, captured.owner);
    }
  }, []);

  // A new revision invalidates consumers' derived tree data, but actions always read the live directory.
  const presentation = useMemo(() => ({ directory, revision }), [directory, revision]);
  const getListing = useCallback(
    (nodeId: string) =>
      session?.active && session.registry.get(navigationListings) === presentation.directory ? presentation.directory?.get(nodeId) : undefined,
    [presentation, session],
  );

  const getChildren = useCallback((nodeId: string) => getListing(nodeId)?.view?.display.map(item => item.node.uri), [getListing]);

  return { captureCurrent, loadChildren, getListing, getChildren, release };
}
