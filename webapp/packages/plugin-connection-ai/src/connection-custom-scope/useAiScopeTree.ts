/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';
import { getPathParent } from '@cloudbeaver/core-utils';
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
}

export function useAiScopeTree({ rootId, dataSourceId, conversationId, allowedIds, selectedIds }: IAiScopeDialogPayload): IAiScopeTree {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  // useTreeData initiates loading, including the root.
  const root = useResource(useAiScopeTree, AiScopeResource, allowedIds?.length === 0 ? null : getKey(rootId), { active: false });
  const { resource } = root;

  const selection = useAiScopeSelection({ selectedIds, allowedIds, getObject });
  const filter = useScopeFilter(() => resource.values.flatMap(branch => [...branch.objects.values()]).filter(node => selection.isVisible(node.id)));

  function getKey(id: string) {
    return { dataSourceId, conversationId, parentId: id === rootId ? undefined : id };
  }

  function getObject(id: string): AiScopeNode | undefined {
    return resource.get(getKey(getPathParent(id)))?.objects.get(id);
  }

  // Folders belong to the saved URI, but don't add a level to the picker.
  async function loadBranch(id: string): Promise<void> {
    const key = getKey(id);

    if (id === rootId) {
      await root.load();
    } else if (resource.getException(key)) {
      await resource.refresh(key);
    } else {
      await resource.load(key);
    }

    const branch = resource.get(key);

    if (branch) {
      const folders = [...branch.objects.values()].filter(node => node.type === AiScopeObjectType.Folder && selection.isVisible(node.id));
      await Promise.all(folders.map(folder => loadBranch(folder.id)));
    }
  }

  function getObjects(id: string): AiScopeNode[] {
    const branch = resource.get(getKey(id));

    if (!branch) {
      return [];
    }

    return [...branch.objects.values()]
      .filter(node => selection.isVisible(node.id))
      .flatMap(node => (node.type === AiScopeObjectType.Folder ? getObjects(node.id) : node));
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
    getChildren(id) {
      return getObjects(id)
        .sort((a, b) => nameOrder.compare(a.name, b.name))
        .map(node => node.id);
    },
    childrenTransformers: [
      (_, id, children) => {
        const branch = resource.get(getKey(id));

        if (!branch) {
          return [];
        }

        const result = filter.result;
        const visible = result ? children.filter(child => result.visible.has(child)) : children;
        const { selectedIds, parents } = selection;
        const last = visible.findLastIndex(child => selectedIds.has(child) || parents.has(child));
        const limit = Math.max(branch.limit, last + 1);

        return visible.length > limit ? [...visible.slice(0, limit), MORE_PREFIX + id] : visible;
      },
    ],
    stateTransformers: [(_, id, state) => (filter.result?.expanded.has(id) ? { ...state, expanded: true } : state)],
    async load(id) {
      if (id.startsWith(MORE_PREFIX)) {
        const parent = id.slice(MORE_PREFIX.length);
        resource.loadMore(getKey(parent), data.getChildren(parent).length - 1);

        return;
      }

      if (id !== rootId) {
        const node = getObject(id);

        if (!node || isScopeLeaf(node) || !selection.isVisible(id)) {
          return;
        }
      }

      try {
        await loadBranch(id);
      } catch (exception: any) {
        data.updateState(id, { expanded: false });
        notificationService.logException(exception, 'plugin_ai_scope_load_error');
      }
    },
  });

  return { data, selection, filter };
}
