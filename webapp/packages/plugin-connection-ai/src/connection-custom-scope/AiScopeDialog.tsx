/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useMemo, useState } from 'react';

import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  Filter,
  Translate,
  useResource,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';
import { getPathParent, getPathParents } from '@cloudbeaver/core-utils';
import { Tree, useTreeData, type INodeRenderer } from '@cloudbeaver/plugin-navigation-tree';

import { useAiScopeSelection } from './useAiScopeSelection.js';
import { AiScopeNode } from './AiScopeNode.js';
import { AiScopeMoreNode } from './AiScopeMoreNode.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';
import { useScopeFilter } from './useScopeFilter.js';
import { AiScopeFilterMenu } from './AiScopeFilterMenu.js';
import { AiScopeResource, type AiScopeNode as ScopeNode } from './AiScopeResource.js';
import { PREVIEW_LIMIT, type IAiScopeDialogPayload, type IAiScopeDialogResult } from './IAiScopeDialogPayload.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';

const nameOrder = new Intl.Collator(undefined, { sensitivity: 'accent' });
const icons = {
  [AiScopeObjectType.Catalog]: 'database',
  [AiScopeObjectType.Schema]: 'schema',
  [AiScopeObjectType.Table]: 'table',
  [AiScopeObjectType.View]: 'view',
};

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, IAiScopeDialogResult> = observer(function AiScopeDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const navTreeSettingsService = useService(NavTreeSettingsService);
  const notificationService = useService(NotificationService);
  const { rootId, dataSourceId, conversationId, allowedIds } = payload;
  const root = useResource(AiScopeDialog, AiScopeResource, allowedIds?.length === 0 ? null : getKey(rootId), { active: false });
  const { resource } = root;

  function isAllowed(id: string) {
    return allowedIds == null || allowedIds.some(parent => id === parent || id.startsWith(parent + '/'));
  }

  function isVisible(id: string) {
    return isAllowed(id) || !!allowedIds?.some(child => child.startsWith(id + '/'));
  }

  function getKey(id: string) {
    return { dataSourceId, conversationId, parentId: id === rootId ? undefined : id };
  }

  function getObject(id: string): ScopeNode | undefined {
    return resource.get(getKey(getPathParent(id)))?.get(id);
  }

  // Keep the original URIs, but skip folder levels in the picker.
  async function loadBranch(id: string): Promise<ScopeNode[]> {
    const key = getKey(id);

    if (id === rootId) {
      await root.load();
    } else if (resource.getException(key)) {
      await resource.refresh(key);
    } else {
      await resource.load(key);
    }

    const children = resource.get(key);
    const nodes = children ? [...children.values()].filter(node => isVisible(node.id)) : [];

    if (!nodes.some(node => node.type === AiScopeObjectType.Folder)) {
      return nodes;
    }

    const groups = await Promise.all(nodes.map(node => (node.type === AiScopeObjectType.Folder ? loadBranch(node.id) : node)));

    return groups.flat();
  }

  const [branches] = useState(() => observable.map<string, { children: string[]; visibleCount?: number }>());

  const selection = useAiScopeSelection({
    selectedIds: payload.selectedIds.filter(isAllowed),
    getParents: getPathParents,
    canSelect: id => isAllowed(id) && isScopeObject(getObject(id)),
  });

  const filter = useScopeFilter(() => resource.values.flatMap(branch => [...branch.values()]).filter(node => isVisible(node.id)));
  const renderers: INodeRenderer[] = useMemo(
    () => [
      id => {
        if (id.startsWith(MORE_PREFIX)) {
          return AiScopeMoreNode;
        }

        return AiScopeNode;
      },
    ],
    [],
  );

  const data = useTreeData({
    rootId: payload.rootId,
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
    getParent: id =>
      id.startsWith(MORE_PREFIX)
        ? id.slice(MORE_PREFIX.length)
        : (getPathParents(id).findLast(parent => parent === rootId || isScopeObject(getObject(parent))) ?? null),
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

      const node = getObject(id);

      if (branches.has(id) || (id !== rootId && (!node || isScopeLeaf(node) || !isVisible(id)))) {
        return;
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

  function handleApply() {
    const selectedIds = getScopeSelectionRoots([...selection.selectedIds].filter(isAllowed), getPathParents).sort();
    const preview = new Map<string, string>();

    for (const id of selectedIds.slice(0, PREVIEW_LIMIT)) {
      const node = getObject(id);
      let name = node?.name ?? payload.preview?.get(id);

      if (node && isScopeLeaf(node)) {
        const schema = getPathParents(id)
          .map(getObject)
          .find(parent => parent?.type === AiScopeObjectType.Schema);

        if (schema) {
          name = `${schema.name}.${node.name}`;
        }
      }

      if (name !== undefined) {
        preview.set(id, name);
      }
    }

    resolveDialog({ selectedIds, preview });
  }

  return (
    <CommonDialogWrapper size="large">
      <CommonDialogHeader title={payload.title} onReject={rejectDialog} />
      <CommonDialogBody noOverflow noBodyPadding>
        <div className="tw:flex tw:flex-col tw:min-h-0 tw:h-full">
          <div className="tw:flex tw:flex-col tw:gap-2 tw:px-4 tw:py-3">
            <div className="tw:flex tw:items-center tw:gap-2">
              <Filter
                className="tw:flex-1 tw:min-w-0"
                placeholder={translate('plugin_ai_scope_search')}
                aria-label={translate('plugin_ai_scope_search')}
                value={filter.query}
                onChange={value => {
                  filter.query = value;
                }}
              />
              <AiScopeFilterMenu filter={filter} />
            </div>
          </div>
          <Tree
            className="tw:min-h-64 tw:max-h-full tw:grow"
            data={data}
            selection={selection}
            nodeRenderers={renderers}
            getNodeHeight={() => 30}
            emptyPlaceholder={() => (
              <div className="tw:p-4">
                <Translate token="ui_no_items_placeholder" />
              </div>
            )}
          />
        </div>
      </CommonDialogBody>
      <CommonDialogFooter className="tw:flex tw:justify-between">
        <Button type="button" variant="secondary" onClick={() => rejectDialog()}>
          {translate('ui_processing_cancel')}
        </Button>
        <Button type="button" onClick={handleApply}>
          {translate('ui_apply')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
