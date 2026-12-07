/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';

import { getNodesFromContext } from '@cloudbeaver/core-navigation-tree';
import type { IDNDData } from '@cloudbeaver/core-ui';

import type { IElementsTree } from '../useElementsTree.js';

const empty: readonly IDNDData[] = [];
const getEmpty = () => empty;
const subscribeEmpty = () => () => {};

export function useIsDraggingInsideProject(projectId: string | null | undefined, tree: IElementsTree | undefined): boolean {
  const observation = projectId ? tree?.activeDragObservation : undefined;
  const snapshot = useSyncExternalStore(observation?.subscribe ?? subscribeEmpty, observation?.getSnapshot ?? getEmpty, getEmpty);

  return !!projectId && isDraggingInsideProject(projectId, observation ? snapshot : (tree?.activeDnDData ?? empty));
}

export function isDraggingInsideProject(projectId: string, data: readonly IDNDData[]): boolean {
  if (!data.length) {
    return false;
  }

  for (const el of data) {
    const nodes = getNodesFromContext(el.context);
    const projectNode = nodes.some(node => node.projectId === projectId);

    if (projectNode) {
      return true;
    }
  }

  return false;
}
