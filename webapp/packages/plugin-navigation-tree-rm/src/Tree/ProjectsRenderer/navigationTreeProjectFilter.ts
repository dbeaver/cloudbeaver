/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode, ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import type { ProjectsService } from '@cloudbeaver/core-projects';
import { isRMProjectNode, resourceManagerNavigationUri, RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import { isDefined } from '@dbeaver/js-helpers';
import type { IElementsTreeFilter } from '@cloudbeaver/plugin-navigation-tree';
import type { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

export function navigationTreeProjectFilter(
  projectsNavNodeService: ProjectsNavNodeService,
  projectsService: ProjectsService,
  resourceManagerService: ResourceManagerService,
  resourceTypeId?: string,
): IElementsTreeFilter {
  return (tree, filter, node, children) => {
    if (isRMProjectNode(node) && resourceTypeId !== undefined) {
      const project = projectsNavNodeService.getProject(node.uri);

      if (!project) {
        return children;
      }

      const resourceFolder = resourceManagerService.getRootFolder(project, resourceTypeId);

      if (resourceFolder === undefined) {
        return children;
      }

      const folderNodeId = resourceManagerNavigationUri(project.id, resourceFolder);

      const nodes = children
        .map(id => tree.getNode(id))
        .filter(isDefined)
        .filter(node => {
          if (node.uri === folderNodeId) {
            return tree.getLoadedChildren(node.uri)?.length;
          }

          return false;
        })
        .map(node => node.uri);

      return nodes;
    }

    if (node.uri !== RESOURCES_NODE_PATH) {
      return children;
    }

    const nodes = children
      .map(id => tree.getNode(id))
      .filter<NavNode>((node => node !== undefined) as (node: NavNode | undefined) => node is NavNode)
      .filter(node => {
        if (isRMProjectNode(node)) {
          const project = projectsNavNodeService.getProject(node.uri);

          if (!project || !projectsService.activeProjects.some(({ id }) => id === project.id)) {
            return false;
          }

          if (resourceTypeId) {
            const resourceFolder = resourceManagerService.getRootFolder(project, resourceTypeId);

            const folderNodeId = resourceManagerNavigationUri(project.id, resourceFolder);

            return (tree.getLoadedChildren(folderNodeId)?.length || 0) > 0 || tree.getListing(node.uri)?.view?.complete === false;
          }

          return (tree.getLoadedChildren(node.uri)?.length || 0) > 0 || tree.getListing(node.uri)?.view?.complete === false;
        }

        return true;
      })
      .map(node => node.uri);

    return nodes;
  };
}
