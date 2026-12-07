/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import type { ProjectsService } from '@cloudbeaver/core-projects';
import { NAV_NODE_TYPE_RM_PROJECT } from '@cloudbeaver/core-resource-manager';
import type { IElementsTreeNodeExpandInfoGetter } from '@cloudbeaver/plugin-navigation-tree';

export function navigationTreeProjectsExpandStateGetter(
  projectsService: ProjectsService,
  projectsNavNodeService: ProjectsNavNodeService,
): IElementsTreeNodeExpandInfoGetter {
  return (tree, nodeId) => {
    const node = tree.getNode(nodeId);

    if (node?.nodeType !== NAV_NODE_TYPE_RM_PROJECT) {
      return null;
    }

    let active = false;
    const project = projectsNavNodeService.getByNodeId(nodeId);

    if (project) {
      active = projectsService.activeProjects.some(({ id }) => id === project.id);
    }

    return {
      expanded: active,
      expandable: false,
    };
  };
}
