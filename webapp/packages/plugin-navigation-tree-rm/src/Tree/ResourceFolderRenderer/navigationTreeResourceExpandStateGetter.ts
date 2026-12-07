/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { resourceManagerNavigationUri } from '@cloudbeaver/core-resource-manager';
import type { IElementsTreeNodeExpandInfoGetter } from '@cloudbeaver/plugin-navigation-tree';
import type { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

export function navigationTreeResourceExpandStateGetter(
  resourceManagerService: ResourceManagerService,
  projectsNavNodeService: ProjectsNavNodeService,
  resourceTypeId?: string,
): IElementsTreeNodeExpandInfoGetter {
  return (tree, nodeId) => {
    const node = tree.getNode(nodeId);

    if (!node?.folder || resourceTypeId === undefined) {
      return null;
    }

    const project = projectsNavNodeService.getProject(nodeId);

    if (!project) {
      return null;
    }

    const resourceFolder = resourceManagerService.getRootFolder(project, resourceTypeId);
    const folderNodeId = resourceManagerNavigationUri(project.id, resourceFolder);

    if (nodeId !== folderNodeId) {
      return null;
    }

    return {
      expanded: true,
      expandable: false,
    };
  };
}
