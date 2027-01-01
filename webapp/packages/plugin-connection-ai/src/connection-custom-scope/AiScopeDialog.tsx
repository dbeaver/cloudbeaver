/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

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
import { hasMorePagesForResourceKey } from '@cloudbeaver/core-resource';
import { getPathParent, getPathParents, MetadataMap } from '@cloudbeaver/core-utils';
import { Tree, useTreeData, type INodeRenderer, type ITreeNodeState } from '@cloudbeaver/plugin-navigation-tree';

import { useAiScopeSelection } from './useAiScopeSelection.js';
import { AiScopeNode } from './AiScopeNode.js';
import { AiScopeMoreNode } from './AiScopeMoreNode.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';
import { useScopeFilter } from './useScopeFilter.js';
import { AiScopeFilterMenu } from './AiScopeFilterMenu.js';
import { AiScopeResource } from './AiScopeResource.js';
import type { IAiScopeDialogPayload } from './IAiScopeDialogPayload.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, string[]> = observer(function AiScopeDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  const { dataSourceId, conversationId, allowedIds } = payload;

  function getKey(parentId: string) {
    return { dataSourceId, conversationId, parentId };
  }

  const { resource: scope } = useResource(AiScopeDialog, AiScopeResource, getKey(payload.rootId), { forceSuspense: true });

  function isAllowed(id: string) {
    return allowedIds == null || allowedIds.some(parent => id === parent || id.startsWith(parent + '/'));
  }

  function getNode(id: string) {
    return scope.getNode(dataSourceId, id, conversationId);
  }

  function canSelect(id: string, node = getNode(id)) {
    return isAllowed(id) && isScopeObject(node);
  }

  const selectedIds = payload.selectedIds.filter(isAllowed);
  const [treeState] = useState(() => {
    const parents = new Set(selectedIds.flatMap(getPathParents));
    return new MetadataMap<string, ITreeNodeState>(id => ({
      expanded: parents.has(id) || id === payload.rootId,
      selected: false,
      showInFilter: false,
    }));
  });

  const selection = useAiScopeSelection({
    selectedIds,
    getParents: getPathParents,
    canSelect,
  });

  const filter = useScopeFilter(payload.rootId, id => scope.get(getKey(id))?.values() ?? []);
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
    externalState: treeState,
    getNode(id) {
      if (id.startsWith(MORE_PREFIX)) {
        return { name: translate('ui_load_more'), leaf: true };
      }

      const node = getNode(id);

      return { name: node?.name || id, icon: node?.icon, leaf: !node || isScopeLeaf(node), selectable: canSelect(id, node) };
    },
    getParent: id => (id.startsWith(MORE_PREFIX) ? id.slice(MORE_PREFIX.length) : getPathParent(id)),
    getChildren(id) {
      const key = getKey(id);
      const children = Array.from(scope.get(key)?.keys() ?? []);

      return hasMorePagesForResourceKey(scope, key) ? [...children, MORE_PREFIX + id] : children;
    },
    childrenTransformers: [
      (_, id, children) => {
        const result = filter.result;
        return result ? children.filter(child => child.startsWith(MORE_PREFIX) || result.visible.has(child)) : children;
      },
    ],
    stateTransformers: [(_, id, state) => (filter.result?.expanded.has(id) ? { ...state, expanded: true } : state)],
    async load(id) {
      const more = id.startsWith(MORE_PREFIX);

      if (id === payload.rootId || (!more && data.getNode(id).leaf)) {
        return;
      }

      try {
        await scope.loadChildren(getKey(more ? data.getParent(id)! : id), more);
      } catch (exception: any) {
        if (!more) {
          data.updateState(id, { expanded: false });
        }

        notificationService.logException(exception, 'plugin_ai_scope_load_error');
      }
    },
  });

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
        <Button
          type="button"
          disabled={conversationId != null && selection.selectedIds.size === 0}
          onClick={() => resolveDialog(getScopeSelectionRoots(selection.selectedIds, getPathParents).sort())}
        >
          {translate('ui_apply')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
