/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode } from '@cloudbeaver/core-navigation-tree';

import type { IElementsTreeCustomNodeInfo } from './useElementsTree.js';

export function transformDescriptionNodeInfo(getNode: (id: string) => NavNode | undefined): IElementsTreeCustomNodeInfo {
  return function transformDescriptionNodeInfo(nodeId, info) {
    const node = getNode(nodeId);

    if (node?.description && !node.folder) {
      return {
        ...info,
        description: node.description,
      };
    }

    return info;
  };
}
