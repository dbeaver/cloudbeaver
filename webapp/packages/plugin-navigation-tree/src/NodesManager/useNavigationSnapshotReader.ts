/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo } from 'react';

import {
  type NavNode,
  navigationEntitiesByUri,
  navigationEntityByUri,
  navigationParentPaths,
  toLegacyNavigationEntity,
} from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

export function useNavigationSnapshotReader(): {
  readonly isCurrent: () => boolean;
  readonly getNode: (nodePath: string) => NavNode | undefined;
  readonly getParents: (nodePath: string) => string[];
} {
  const session = useEffectSession();

  return useMemo(
    () => ({
      isCurrent: () => session?.active === true,
      getNode: (nodePath: string) => (session?.active ? toLegacyNavigationEntity(session.registry.get(navigationEntityByUri(nodePath))) : undefined),
      getParents: (nodePath: string) => {
        const snapshot = session?.active ? session.registry.get(navigationEntitiesByUri) : null;

        return navigationParentPaths(nodePath, path => snapshot?.get(path));
      },
    }),
    [session],
  );
}
