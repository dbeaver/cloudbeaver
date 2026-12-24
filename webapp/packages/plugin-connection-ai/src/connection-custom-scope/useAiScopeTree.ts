/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observable } from 'mobx';
import { useState } from 'react';

import { useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';
import { getPathParent, getPathParents } from '@cloudbeaver/core-utils';
import { useTreeData, type ITreeData } from '@cloudbeaver/plugin-navigation-tree';

import { AiScopeResource, type AiScopeNode } from './AiScopeResource.js';
import type { IAiScopeDialogPayload } from './IAiScopeDialogPayload.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';
import { useAiScopeSelection } from './useAiScopeSelection.js';
import { useScopeFilter } from './useScopeFilter.js';

const nameOrder = new Intl.Collator(undefined, { sensitivity: 'accent' });
const icons = {
  [AiScopeObjectType.Catalog]: 'database',
  [AiScopeObjectType.Schema]: 'schema',
  [AiScopeObjectType.Table]: 'table',
  [AiScopeObjectType.View]: 'view',
};

interface IAiScopeTree {
  data: ITreeData;
  selection: ReturnType<typeof useAiScopeSelection>;
  filter: ReturnType<typeof useScopeFilter>;
  getObjectName(id: string): string | undefined;
}

export function useAiScopeTree({ rootId, dataSourceId, conversationId, allowedIds, selectedIds }: IAiScopeDialogPayload): IAiScopeTree {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  const navTreeSettingsService = useService(NavTreeSettingsService);

  const [branches] = useState(() => observable.map<string, { children: string[]; visibleCount?: number }>());

  // useTreeData initiates loading, including the root.
  const root = useResource(useAiScopeTree, AiScopeResource, allowedIds?.length === 0 ? null : getKey(rootId), { active: false });
  const { resource } = root;

  const selection = useAiScopeSelection({ selectedIds, allowedIds, getObject });
  const filter = useScopeFilter(() => resource.values.flatMap(branch => [...branch.values()]).filter(node => selection.isVisible(node.id)));

  function getKey(id: string) {
    return { dataSourceId, conversationId, parentId: id === rootId ? undefined : id };
  }

  function getObject(id: string): AiScopeNode | undefined {
    return resource.get(getKey(getPathParent(id)))?.get(id);
  }

  function getObjectName(id: string): string | undefined {
    const node = getObject(id);

    if (!node || !isScopeLeaf(node)) {
      return node?.name;
    }

    const schema = getPathParents(id)
      .map(getObject)
      .find(parent => parent?.type === AiScopeObjectType.Schema);

    return schema ? `${schema.name}.${node.name}` : node.name;
  }

  // Keep the original URIs, but skip folder levels in the picker.
  async function loadBranch(id: string): Promise<AiScopeNode[]> {
    const key = getKey(id);

    if (id === rootId) {
      await root.load();
    } else if (resource.getException(key)) {
      await resource.refresh(key);
    } else {
      await resource.load(key);
    }

    const children = resource.get(key);
    const nodes = children ? [...children.values()].filter(node => selection.isVisible(node.id)) : [];

    if (!nodes.some(node => node.type === AiScopeObjectType.Folder)) {
      return nodes;
    }

    const groups = await Promise.all(nodes.map(node => (node.type === AiScopeObjectType.Folder ? loadBranch(node.id) : node)));

    return groups.flat();
  }

  const data = useTreeData({
    rootId,
    getNode(id) {
      if (id.startsWith(MORE_PREFIX)) {
        return { name: translate('ui_load_more'), leaf: true };
      }

      const node = getObject(id);

      if (!node || node.type === AiScopeObjectType.Folder) {
        return { name: id };
      }

      return {
        name: node.name || id,
        tooltip: node.description?.replace(/[\r\n]+/g, ' '),
        icon: `platform:/plugin/org.jkiss.dbeaver.model/icons/tree/${icons[node.type]}.svg`,
        leaf: isScopeLeaf(node),
      };
    },
    getParent(id) {
      if (id === rootId) {
        return null;
      }

      if (id.startsWith(MORE_PREFIX)) {
        return id.slice(MORE_PREFIX.length);
      }

      let parent = getPathParent(id);

      while (parent !== rootId && getObject(parent)?.type === AiScopeObjectType.Folder) {
        parent = getPathParent(parent);
      }

      return parent;
    },
    getChildren: id => branches.get(id)?.children ?? [],
    childrenTransformers: [
      (_, id, children) => {
        const { result } = filter;
        const visible = result ? children.filter(child => result.visible.has(child)) : children;
        const limit = branches.get(id)?.visibleCount ?? navTreeSettingsService.childrenLimit;

        if (visible.length <= limit) {
          return visible;
        }

        // Keep saved selections visible when their parent is opened.
        const { selectedIds, parents } = selection;
        const lastSelected = visible.findLastIndex(child => selectedIds.has(child) || parents.has(child));
        const count = Math.max(limit, lastSelected + 1);

        return count < visible.length ? [...visible.slice(0, count), MORE_PREFIX + id] : visible;
      },
    ],
    stateTransformers: [(_, id, state) => (filter.result?.expanded.has(id) ? { ...state, expanded: true } : state)],
    async load(id) {
      if (id.startsWith(MORE_PREFIX)) {
        const parent = id.slice(MORE_PREFIX.length);
        const branch = branches.get(parent);

        if (branch) {
          const shown = data.getChildren(parent).length - 1; // Exclude the Load More row.
          branch.visibleCount = shown + navTreeSettingsService.childrenLimit;
        }

        return;
      }

      if (branches.has(id)) {
        return;
      }

      if (id !== rootId) {
        const node = getObject(id);

        if (!node || isScopeLeaf(node) || !selection.isVisible(id)) {
          return;
        }
      }

      try {
        const objects = await loadBranch(id);

        if (!resource.has(getKey(id))) {
          return;
        }

        const children = objects.sort((a, b) => nameOrder.compare(a.name, b.name)).map(node => node.id);
        branches.set(id, { children });
      } catch (exception: any) {
        data.updateState(id, { expanded: false });
        notificationService.logException(exception, 'plugin_ai_scope_load_error');
      }
    },
  });

  return { data, selection, filter, getObjectName };
}
