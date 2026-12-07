/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useStateDelay } from '@cloudbeaver/core-blocks';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { type IDNDBoxSnapshot, useDNDBoxSnapshot } from '@cloudbeaver/core-ui';

import { useNavigationDrop } from './useNavigationDrop.js';

interface INodeState {
  expanded: boolean;
  expand: () => void;
}

interface IRootDropState {
  readonly hasItem: boolean;
  readonly canDrop: boolean;
  readonly isOverCurrent: boolean;
}

interface INodeDropState {
  readonly canExpand: boolean;
  readonly showIndicator: boolean;
}

export function useNavTreeDropBox(targetNode: NavNode | undefined): IDNDBoxSnapshot<IRootDropState> {
  return useDNDBoxSnapshot(useNavTreeDropOptions(targetNode), monitor => ({
    isOverCurrent: monitor.isOver({ shallow: true }),
    canDrop: monitor.canDrop(),
    hasItem: !!monitor.getItem(),
  }));
}

export function useNavTreeNodeDropBox(targetNode: NavNode, nodeState: INodeState): IDNDBoxSnapshot<INodeDropState> {
  const dndBox = useDNDBoxSnapshot(useNavTreeDropOptions(targetNode), monitor => {
    const isOverCurrent = monitor.isOver({ shallow: true });
    const canDrop = monitor.canDrop();
    const canExpand = isOverCurrent && canDrop;

    return { canExpand, showIndicator: canExpand && !!monitor.getItem() };
  });

  useStateDelay(dndBox.state.canExpand, 600, () => {
    if (dndBox.state.canExpand && !nodeState.expanded) {
      nodeState.expand();
    }
  });

  return dndBox;
}

function useNavTreeDropOptions(targetNode: NavNode | undefined) {
  const { canDrop, drop } = useNavigationDrop();

  return {
    canDrop(moveContexts: IDataContextProvider) {
      return targetNode !== undefined && canDrop(targetNode.uri, moveContexts);
    },
    onDrop(moveContexts: IDataContextProvider) {
      if (targetNode) {
        void drop(targetNode.uri, moveContexts);
      }
    },
  };
}
