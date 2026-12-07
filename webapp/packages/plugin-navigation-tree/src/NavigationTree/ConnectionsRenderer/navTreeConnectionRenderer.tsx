/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Translate, TreeNodeNestedMessage } from '@cloudbeaver/core-blocks';
import { createConnectionParam, NAV_NODE_TYPE_CONNECTION, useConnectionTypeColor } from '@cloudbeaver/core-connections';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { clsx } from '@dbeaver/ui-kit';

import { useNode } from '../../NodesManager/useNode.js';
import type { NavigationNodeRendererComponent } from '../ElementsTree/NavigationNodeComponent.js';
import { NavigationNodeRendererLoader } from '../ElementsTree/NavigationTreeNode/NavigationNodeRendererLoader.js';
import type { IElementsTreeCustomRenderer } from '../ElementsTree/useElementsTree.js';
import { ConnectionNavNodeControl } from './ConnectionNavNodeControl.js';

export function navTreeConnectionRenderer(getNode: (id: string) => NavNode | undefined): IElementsTreeCustomRenderer {
  return {
    matches: nodeId => getNode(nodeId)?.nodeType === NAV_NODE_TYPE_CONNECTION,
    Component: ConnectionRenderer,
  };
}

const ConnectionRenderer: NavigationNodeRendererComponent = observer(function ConnectionRenderer({
  nodeId,
  path,
  dragging,
  component,
  className,
  expanded,
}) {
  const { node } = useNode(nodeId);

  const connectionKey = node?.projectId && node.objectId ? createConnectionParam(node.projectId, node.objectId) : undefined;
  const typeColor = useConnectionTypeColor(connectionKey);

  if (!node) {
    return (
      <TreeNodeNestedMessage>
        <Translate token="app_navigationTree_node_not_found" />
      </TreeNodeNestedMessage>
    );
  }

  return (
    <NavigationNodeRendererLoader
      node={node}
      path={path}
      expanded={expanded}
      dragging={dragging}
      style={typeColor ? ({ ['--connection-type-color']: typeColor } as React.CSSProperties) : undefined}
      className={clsx(
        typeColor && 'tw:[&_[data-tree-node-control]]:border-l-2 tw:[&_[data-tree-node-control]]:border-l-[var(--connection-type-color)]',
        className,
      )}
      control={ConnectionNavNodeControl}
      component={component}
    />
  );
});
