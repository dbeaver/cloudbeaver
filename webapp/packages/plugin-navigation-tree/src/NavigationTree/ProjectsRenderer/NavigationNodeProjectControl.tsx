/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import React, { forwardRef, useContext } from 'react';

import { s, TreeNodeContext, TreeNodeControl, TreeNodeName, useContextMenuPosition, useS } from '@cloudbeaver/core-blocks';
import { EventContext, EventStopPropagationFlag } from '@cloudbeaver/core-events';

import { ElementsTreeContext } from '../ElementsTree/ElementsTreeContext.js';
import { useNode } from '../../NodesManager/useNode.js';
import { useNavigationSnapshotReader } from '../../NodesManager/useNavigationSnapshotReader.js';
import type { NavTreeControlComponent, NavTreeControlProps } from '../ElementsTree/NavigationNodeComponent.js';
import { useIsDraggingInsideProject } from '../ElementsTree/NavigationTreeNode/isDraggingInsideProject.js';
import { TreeNodeMenuLoader } from '../ElementsTree/NavigationTreeNode/TreeNodeMenu/TreeNodeMenuLoader.js';
import style from './NavigationNodeProjectControl.module.css';

export const NavigationNodeProjectControl: NavTreeControlComponent = observer<NavTreeControlProps, HTMLDivElement>(
  forwardRef(function NavigationNodeProjectControl({ node, dndElement, dndPlaceholder, className }, ref) {
    const styles = useS(style);
    const contextMenuPosition = useContextMenuPosition();
    const treeNodeContext = useContext(TreeNodeContext);
    const elementsTreeContext = useContext(ElementsTreeContext);
    const navigation = useNavigationSnapshotReader();
    const { isOutdated } = useNode(node.uri);
    const outdated = isOutdated() && !treeNodeContext.loading;
    const selected = treeNodeContext.selected;

    const isDragging = useIsDraggingInsideProject(node.projectId, elementsTreeContext?.tree);

    function handlePortalClick(event: React.MouseEvent<HTMLDivElement>) {
      EventContext.set(event, EventStopPropagationFlag);

      if (!treeNodeContext.selected) {
        treeNodeContext.select();
      }
    }

    function handleContextMenuOpen(event: React.MouseEvent<HTMLDivElement>) {
      contextMenuPosition.open(event);

      if (!treeNodeContext.selected) {
        treeNodeContext.select();
      }
    }

    function handleClick(event: React.MouseEvent<HTMLDivElement>) {
      treeNodeContext.select(event.ctrlKey || event.metaKey);
    }

    function handleDbClick() {
      const current = navigation.getNode(node.uri);

      if (current) {
        void elementsTreeContext?.tree.open(current, navigation.getParents(current.uri), false);
      }
    }

    if (elementsTreeContext?.tree.settings?.projects === false && !isDragging) {
      return null;
    }

    return (
      <TreeNodeControl
        ref={ref}
        className={s(styles, { treeNodeControl: true, outdated, dragging: isDragging }, className)}
        onClick={handleClick}
        onDoubleClick={handleDbClick}
        onContextMenu={handleContextMenuOpen}
      >
        <TreeNodeName className={s(styles, { treeNodeName: true })} title={node.name}>
          <div className={s(styles, { nameBox: true })}>{node.name}</div>
        </TreeNodeName>
        {!dndPlaceholder && (
          <div className={s(styles, { portal: true })} onClick={handlePortalClick}>
            <TreeNodeMenuLoader contextMenuPosition={contextMenuPosition} node={node} selected={selected} />
          </div>
        )}
      </TreeNodeControl>
    );
  }),
);

NavigationNodeProjectControl.displayName = 'NavigationNodeProjectControl';
