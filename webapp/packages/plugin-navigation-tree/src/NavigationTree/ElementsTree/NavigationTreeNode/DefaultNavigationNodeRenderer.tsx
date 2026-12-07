/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Translate, TreeNodeNestedMessage } from '@cloudbeaver/core-blocks';

import { useNode } from '../../../NodesManager/useNode.js';
import type { NavigationNodeRendererComponent } from '../NavigationNodeComponent.js';
import { NavigationNodeRendererLoader } from './NavigationNodeRendererLoader.js';

export const DefaultNavigationNodeRenderer: NavigationNodeRendererComponent = function DefaultNavigationNodeRenderer({
  nodeId,
  path,
  expanded,
  dragging,
  className,
  component,
}) {
  const { node } = useNode(nodeId);

  if (!node) {
    return (
      <TreeNodeNestedMessage>
        <Translate token="app_navigationTree_node_not_found" />
      </TreeNodeNestedMessage>
    );
  }

  return <NavigationNodeRendererLoader node={node} path={path} expanded={expanded} dragging={dragging} className={className} component={component} />;
};
