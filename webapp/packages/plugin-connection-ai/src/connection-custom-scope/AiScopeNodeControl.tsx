/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { forwardRef, use } from 'react';
import { observer } from 'mobx-react-lite';

import { clsx } from '@dbeaver/ui-kit';
import {
  TreeNodeSelect,
  TreeNodeControl,
  TreeNodeDescription,
  TreeNodeExpand,
  TreeNodeIcon,
  TreeNodeName,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { TreeContext, TreeDataContext, TreeSelectionContext, type NodeControlComponent } from '@cloudbeaver/plugin-navigation-tree';

import type { IAiScopeSelection } from './useAiScopeSelection.js';

export const AiScopeNodeControl: NodeControlComponent = observer(
  forwardRef(function AiScopeNodeControl({ nodeId }, ref) {
    const data = use(TreeDataContext)!;
    const tree = use(TreeContext)!;
    const selection = use(TreeSelectionContext) as IAiScopeSelection;
    const translate = useTranslate();
    const node = data.getNode(nodeId);
    const { selected, indeterminate } = selection.getSelection(nodeId);
    const inherited = selection.isInherited(nodeId);
    const selectable = selection.canSelect(nodeId);
    const { expanded } = data.getState(nodeId);
    const emptyFolder = !node.leaf && expanded && data.getUnfilteredChildren(nodeId).length === 0;
    const disabled = !selectable || (emptyFolder && !selected) || inherited;

    return (
      <TreeNodeControl
        ref={ref}
        style={{ height: tree.getNodeHeight(nodeId) }}
        className="tw:px-4! tw:min-w-0 tw:before:pointer-events-none"
        tabIndex={-1}
      >
        <TreeNodeSelect
          aria-label={node.name}
          selected={selectable && selected}
          indeterminate={indeterminate}
          disabled={disabled}
          title={disabled ? translate(inherited ? 'plugin_ai_scope_inherited' : 'plugin_ai_scope_folder') : undefined}
          onSelect={() => selection.select(nodeId)}
        />
        <TreeNodeExpand disabled={emptyFolder} leaf={node.leaf} />
        <TreeNodeIcon className="tw:w-4! tw:h-4! tw:mx-2!" icon={node.icon} />
        <TreeNodeName
          className="tw:grow tw:min-w-0 tw:gap-2"
          title={node.name}
          onDoubleClick={node.leaf || emptyFolder ? undefined : () => tree.expandNode(nodeId, !expanded)}
        >
          <span
            className={clsx('tw:truncate tw:grow', { 'tw:font-bold': selected && !inherited, 'tw:text-(--theme-text-hint-on-light)': inherited })}
          >
            {node.name}
          </span>
          {node.tooltip && (
            <TreeNodeDescription className="tw:basis-3/10 tw:shrink-0 tw:truncate" title={node.tooltip}>
              {node.tooltip}
            </TreeNodeDescription>
          )}
        </TreeNodeName>
      </TreeNodeControl>
    );
  }),
);
