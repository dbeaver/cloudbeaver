/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isProjectNode, type NavNode, NodeManagerUtils, ProjectsNavNodeService, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';
import type { DirectoryProject } from '@cloudbeaver/core-projects';

import type { IElementsTreeFilter } from '../ElementsTree/useElementsTree.js';

export function navigationTreeProjectFilter(
  projectsNavNodeService: ProjectsNavNodeService,
  activeProjects: readonly DirectoryProject[],
): IElementsTreeFilter {
  return (tree, filter, node, children) => {
    if (node.uri !== ROOT_NODE_PATH) {
      return children;
    }

    const nodes = children
      .map(id => tree.getNode(id))
      .filter<NavNode>((node => node !== undefined) as (node: NavNode | undefined) => node is NavNode)
      .filter(node => {
        if (isProjectNode(node)) {
          const project = projectsNavNodeService.getProject(node.uri);

          if (!project || !activeProjects.some(({ id }) => id === project.id)) {
            return false;
          }

          const view = tree.getListing(node.uri)?.view;

          return view && (view.display.length > 0 || !view.complete);
        }

        return NodeManagerUtils.isDatabaseObject(node.uri);
      })
      .map(node => node.uri);

    return nodes;
  };
}
