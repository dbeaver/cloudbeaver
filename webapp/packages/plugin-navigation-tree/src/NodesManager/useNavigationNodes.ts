/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useMemo } from 'react';

import { navigationEntitiesByUri, navigationParentPaths, type NavNode, toLegacyNavigationEntity } from '@cloudbeaver/core-navigation-tree';

/** A passive render snapshot for tree callbacks whose node IDs are not known up front. */
export function useNavigationNodes(): {
  readonly getNode: (nodePath: string) => NavNode | undefined;
  readonly getParent: (nodePath: string) => string | null;
  readonly getParents: (nodePath: string) => string[];
  readonly isOutdated: (nodePath: string) => boolean;
} {
  const snapshot = useAtomValue(navigationEntitiesByUri);

  return useMemo(
    () => ({
      getNode: nodePath => toLegacyNavigationEntity(snapshot?.get(nodePath)),
      getParent: nodePath => snapshot?.get(nodePath)?.parent?.value?.uri ?? null,
      getParents: nodePath => navigationParentPaths(nodePath, path => snapshot?.get(path)),
      isOutdated: nodePath => {
        const entity = snapshot?.get(nodePath);

        return entity?.base?.stale !== false || entity.parent?.stale === true;
      },
    }),
    [snapshot],
  );
}
