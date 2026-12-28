/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode, NavNodeInfoResource, ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { isResourceOfType } from '@cloudbeaver/core-projects';
import { resourceKeyList } from '@cloudbeaver/core-resource';
import { isRMResourceNode } from '@cloudbeaver/core-resource-manager';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import type { IElementsTreeFilter } from '@cloudbeaver/plugin-navigation-tree';
import type { IResourceManagerPanelType } from '../../ResourceManagerPanel/IResourceManagerPanelType.js';
import { getResourceRootType } from '../../NavNodes/getResourceRootType.js';

export function navigationTreeResourceTypeFilter(
  navNodeInfoResource: NavNodeInfoResource,
  projectsNavNodeService: ProjectsNavNodeService,
  enabledTypes: readonly IResourceManagerPanelType[],
  resourceTypeId?: string,
): IElementsTreeFilter {
  const allowed = enabledTypes.map(type => type.id).filter(id => !resourceTypeId || id === resourceTypeId);

  return (tree, filter, node, children) => {
    const nodes = navNodeInfoResource
      .get(resourceKeyList(children))
      .filter<NavNode>(isNotNullDefined)
      .filter(node => {
        if (isRMResourceNode(node)) {
          const project = projectsNavNodeService.getProject(node.uri);

          if (!project?.canViewResources) {
            return false;
          }

          if (node.folder) {
            const root = getResourceRootType(project, node.uri);

            return !root || allowed.includes(root.id);
          }

          return project.resourceTypes.some(type => allowed.includes(type.id) && isResourceOfType(type, node.uri));
        }

        return true;
      })
      .map(node => node.uri);

    return nodes;
  };
}
