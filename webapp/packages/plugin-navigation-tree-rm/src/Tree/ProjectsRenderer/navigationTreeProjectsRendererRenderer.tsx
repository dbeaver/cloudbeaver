/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { s, SContext, type StyleRegistry, Translate, TreeNodeNestedMessage, useS } from '@cloudbeaver/core-blocks';
import type { NavNode, ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { isRMProjectNode, resourceManagerNavigationUri } from '@cloudbeaver/core-resource-manager';
import {
  ElementsTreeContext,
  type IElementsTreeCustomRenderer,
  NavigationNodeControlRendererStyles,
  NavigationNodeNestedStyles,
  type NavigationNodeRendererComponent,
  NavigationNodeRendererLoader,
  useIsDraggingInsideProject,
  useNode,
} from '@cloudbeaver/plugin-navigation-tree';
import type { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { NavigationNodeProjectControl } from './NavigationNodeProjectControl.js';
import style from './NavigationTreeProjectsRendererRenderer.module.css';

const registry: StyleRegistry = [
  [
    NavigationNodeNestedStyles,
    {
      mode: 'append',
      styles: [style],
    },
  ],
  [
    NavigationNodeControlRendererStyles,
    {
      mode: 'append',
      styles: [style],
    },
  ],
];

export function navigationTreeProjectsRendererRenderer(
  getNode: (id: string) => NavNode | undefined,
  resourceManagerService: ResourceManagerService,
  projectsNavNodeService: ProjectsNavNodeService,
  resourceTypeId?: string,
): IElementsTreeCustomRenderer {
  return {
    matches: nodeId => {
      const node = getNode(nodeId);

      if (isRMProjectNode(node)) {
        return true;
      }

      if (!node?.folder || resourceTypeId === undefined) {
        return false;
      }

      const project = projectsNavNodeService.getProject(nodeId);

      if (!project) {
        return false;
      }

      const resourceFolder = resourceManagerService.getRootFolder(project, resourceTypeId);
      const folderNodeId = resourceManagerNavigationUri(project.id, resourceFolder);

      return nodeId === folderNodeId;
    },
    Component: ProjectRenderer,
  };
}

const ProjectRenderer: NavigationNodeRendererComponent = observer(function ProjectRenderer({
  nodeId,
  path,
  dragging,
  component,
  className,
  expanded,
}) {
  const styles = useS(style);
  const elementsTreeContext = useContext(ElementsTreeContext);

  const { node } = useNode(nodeId);

  const isDragging = useIsDraggingInsideProject(node?.projectId, elementsTreeContext?.tree);

  const hideProjects = elementsTreeContext?.tree.settings?.projects === false && !isDragging;

  if (!node) {
    return (
      <TreeNodeNestedMessage>
        <Translate token="app_navigationTree_node_not_found" />
      </TreeNodeNestedMessage>
    );
  }

  return (
    <SContext registry={registry}>
      <NavigationNodeRendererLoader
        node={node}
        path={path}
        expanded={expanded}
        dragging={dragging}
        className={s(styles, { projectNode: true, hideProjects }, className)}
        control={NavigationNodeProjectControl}
        component={component}
      />
    </SContext>
  );
});
