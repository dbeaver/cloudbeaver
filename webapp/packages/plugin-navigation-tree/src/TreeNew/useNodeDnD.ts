/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { useMergeRefs } from '@cloudbeaver/core-blocks';
import { useDataContext } from '@cloudbeaver/core-data-context';
import { useDNDBoxSnapshot, useDNDDataSnapshot } from '@cloudbeaver/core-ui';

import { TreeDnDContext } from './contexts/TreeDnDContext.js';

export interface INodeDnD {
  state: {
    isDragging: boolean;
    isOverCurrent: boolean;
    canDrop: boolean;
  };
  setRef: React.RefCallback<Element>;
}

export function useNodeDnD(nodeId: string): INodeDnD {
  const treeDnD = useContext(TreeDnDContext);
  const context = useDataContext();

  const dndData = useDNDDataSnapshot(context, {
    canDrag: () => (treeDnD ? treeDnD.canDrag(nodeId) : false),
    onDragStart: () => {
      treeDnD?.getContext(nodeId, context);
    },
    onDragEnd: () => {
      treeDnD?.getContext(nodeId, context);
    },
  });

  const dndBox = useDNDBoxSnapshot(
    {
      canDrop: (moveContext, isOver) => {
        if (!treeDnD || !isOver) {
          return false;
        }

        return treeDnD.canDrop(nodeId, moveContext);
      },
      onDrop: moveContext => treeDnD?.onDrop(nodeId, moveContext),
    },
    monitor => ({ isOverCurrent: monitor.isOver({ shallow: true }), canDrop: monitor.canDrop() }),
  );

  const setRef = useMergeRefs<Element>(dndData.setTargetRef as React.RefCallback<Element>, dndBox.setRef as React.RefCallback<Element>);

  return {
    state: {
      isDragging: treeDnD ? dndData.state.isDragging : false,
      isOverCurrent: treeDnD ? dndBox.state.isOverCurrent : false,
      canDrop: treeDnD ? dndBox.state.canDrop : false,
    },
    setRef,
  };
}
