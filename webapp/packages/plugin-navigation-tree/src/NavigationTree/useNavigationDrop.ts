/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useRef } from 'react';

import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ENodeMoveType, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';

import { useNavigationSnapshotReader } from '../NodesManager/useNavigationSnapshotReader.js';

type Preview = { started: number; pending: boolean; allowed: boolean };
type Lifetime = {
  read: ReturnType<typeof useNavigationSnapshotReader>;
  previews: WeakMap<IDataContextProvider, Map<string, Preview>>;
};

export function useNavigationDrop(): {
  canDrop: (target: string, context: IDataContextProvider) => boolean;
  drop: (target: string, context: IDataContextProvider) => Promise<void>;
} {
  const navNodeManagerService = useService(NavNodeManagerService);
  const notificationService = useService(NotificationService);
  const navigation = useNavigationSnapshotReader();
  const lifetime = useRef<Lifetime | null>(null);

  useLayoutEffect(() => {
    lifetime.current = { read: navigation, previews: new WeakMap() };

    return () => {
      lifetime.current = null;
    };
  }, [navigation]);

  function canDrop(target: string, context: IDataContextProvider): boolean {
    const scope = lifetime.current;
    const targetNode = navigation.getNode(target);

    if (!scope || scope.read !== navigation || !targetNode) {
      return false;
    }

    const byTarget = scope.previews.get(context) ?? new Map<string, Preview>();
    scope.previews.set(context, byTarget);
    const previous = byTarget.get(target);
    const now = Date.now();

    if (previous?.pending || (previous && now - previous.started < 300)) {
      return previous.allowed;
    }

    const preview = { started: now, pending: true, allowed: previous?.allowed ?? false };
    byTarget.set(target, preview);

    void navNodeManagerService.canMove(targetNode, context).then(
      allowed => {
        preview.allowed = allowed;
        preview.pending = false;
      },
      () => {
        preview.allowed = false;
        preview.pending = false;
      },
    );

    return preview.allowed;
  }

  async function drop(target: string, context: IDataContextProvider): Promise<void> {
    const scope = lifetime.current;
    const targetNode = navigation.getNode(target);
    const current = () => scope?.read === navigation && lifetime.current === scope && navigation.isCurrent();

    if (!scope || !targetNode || !current()) {
      return;
    }

    scope.previews.delete(context);

    try {
      // A preview only controls hover feedback. The drop must pass a fresh check.
      if (!(await navNodeManagerService.canMove(targetNode, context)) || !current()) {
        return;
      }

      await navNodeManagerService.onMove.execute({ type: ENodeMoveType.Drop, targetNode, moveContexts: context });
    } catch (error) {
      if (current()) {
        notificationService.logException(error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  return { canDrop, drop };
}
