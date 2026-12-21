/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { NAV_NODE_TYPE_PROJECT, type DirectoryProject } from '@cloudbeaver/core-projects';

import type { IElementsTreeNodeExpandInfoGetter } from '../ElementsTree/useElementsTree.js';

export function navigationTreeProjectsExpandStateGetter(
  activeProjects: readonly DirectoryProject[],
  projectsNavNodeService: ProjectsNavNodeService,
): IElementsTreeNodeExpandInfoGetter {
  return (tree, nodeId) => {
    const node = tree.getNode(nodeId);

    if (node?.nodeType !== NAV_NODE_TYPE_PROJECT) {
      return null;
    }

    let active = false;
    const project = projectsNavNodeService.getByNodeId(nodeId);

    if (project) {
      active = activeProjects.some(({ id }) => id === project.id);
    }

    return {
      expanded: active,
      expandable: false,
    };
  };
}
