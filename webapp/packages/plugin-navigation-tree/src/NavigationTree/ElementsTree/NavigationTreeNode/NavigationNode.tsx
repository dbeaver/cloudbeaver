/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useDeferredValue, useEffect } from 'react';

import { s, TreeNode, useMergeRefs, useObjectRef, useS } from '@cloudbeaver/core-blocks';
import { useDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_NAV_NODES, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { useDNDDataSnapshot } from '@cloudbeaver/core-ui';

import { useNavTreeNodeDropBox } from '../../useNavTreeDropBox.js';
import type { NavigationNodeComponent } from '../NavigationNodeComponent.js';
import componentStyle from './NavigationNode.module.css';
import { DATA_ATTRIBUTE_NODE_EDITING } from './NavigationNode/DATA_ATTRIBUTE_NODE_EDITING.js';
import { NavigationNodeNested } from './NavigationNode/NavigationNodeNested.js';
import { NavigationNodeControlRenderer } from './NavigationNodeControlRenderer.js';
import { useNavigationNode } from './useNavigationNode.js';

export const NavigationNode: NavigationNodeComponent = observer(function NavigationNode({
  node,
  component,
  path,
  control: externalControl,
  expanded: externalExpanded,
  className,
  style,
}) {
  const styles = useS(componentStyle);
  const navNodeManagerService = useService(NavNodeManagerService);
  const navNode = useNavigationNode(node, path);
  const context = useDataContext();

  const dndData = useDNDDataSnapshot(context, {
    canDrag: () => {
      const el = navNode.ref.current;
      const editing = el?.getAttribute(DATA_ATTRIBUTE_NODE_EDITING) === 'true';

      return !editing;
    },
    onDragStart: async () => {
      if (!navNode.selected) {
        navNode.select(false);
      }

      navNode.setDnDState(dragRegistration, true);

      // strange way to preload alias while dragging
      await navNodeManagerService.getNodeDatabaseAlias(node.uri);
    },
    onDragEnd: () => {
      navNode.setDnDState(dragRegistration, false);
    },
  });

  const dragRegistration = useObjectRef(() => ({ ...dndData }), dndData);
  const controlRef = useMergeRefs(navNode.ref, dndData.setTargetRef);

  const dndBox = useNavTreeNodeDropBox(node, {
    expanded: navNode.expanded,
    expand: navNode.expand,
  });

  useDataContextLink(context, (context, id) => {
    context.set(DATA_CONTEXT_NAV_NODE, node, id);
    context.set(DATA_CONTEXT_NAV_NODES, navNode.getSelected, id);
  });

  if (navNode.leaf || !navNode.loaded) {
    externalExpanded = false;
  }

  const expanded = useDeferredValue((navNode.expanded || externalExpanded) && navNode.loaded);

  useEffect(
    () => () => {
      navNode.setDnDState(dragRegistration, false);
    },
    [dragRegistration, navNode],
  );

  return (
    <TreeNode
      ref={dndBox.setRef}
      group={navNode.group}
      loading={navNode.loading}
      disabled={navNode.disabled}
      selected={navNode.selected}
      indeterminateSelected={navNode.indeterminateSelected}
      expanded={navNode.expanded}
      showInFilter={navNode.showInFilter}
      externalExpanded={externalExpanded}
      leaf={navNode.leaf}
      className={s(styles, { treeNode: true, hovered: dndBox.state.showIndicator, expanded: externalExpanded ?? navNode.expanded }, className)}
      style={style}
      onExpand={navNode.expand}
      onClick={navNode.click}
      onOpen={navNode.open}
      onSelect={navNode.select}
    >
      {/* <DNDPreview data={dndData} src="/icons/empty.svg" /> */}
      <NavigationNodeControlRenderer ref={controlRef} navNode={navNode} dragging={dndData.state.isDragging} control={externalControl} node={node} />
      {expanded && <NavigationNodeNested nodeId={node.uri} path={path} component={component} className={s(styles, { navNodeNested: true })} />}
    </TreeNode>
  );
});
