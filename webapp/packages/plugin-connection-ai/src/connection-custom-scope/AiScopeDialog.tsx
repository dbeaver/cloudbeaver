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
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { hasMorePagesForResourceKey } from '@cloudbeaver/core-resource';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';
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

const icons = {
  [AiScopeObjectType.Folder]: 'folder',
  [AiScopeObjectType.Catalog]: 'database',
  [AiScopeObjectType.Schema]: 'schema',
  [AiScopeObjectType.Table]: 'table',
  [AiScopeObjectType.View]: 'view',
};

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, string[]> = observer(function AiScopeDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const aiScopeResource = useService(AiScopeResource);
  const notificationService = useService(NotificationService);
  const { rootId, dataSourceId, conversationId, allowedIds } = payload;

  function isAllowed(id: string) {
    return allowedIds == null || allowedIds.some(parent => id === parent || id.startsWith(parent + '/'));
  }

  function isVisible(id: string) {
    return isAllowed(id) || !!allowedIds?.some(child => child.startsWith(id + '/'));
  }

  function getKey(id: string) {
    return { dataSourceId, conversationId, parentId: id === rootId ? undefined : id };
  }

  function getObject(id: string) {
    return aiScopeResource.getNode(dataSourceId, id, conversationId);
  }

  function getChildren(id: string) {
    const children = aiScopeResource.get(getKey(id));
    return children ? [...children.values()].filter(node => isVisible(node.id)) : [];
  }

  const selection = useAiScopeSelection({
    selectedIds: payload.selectedIds.filter(isAllowed),
    getParents: getPathParents,
    canSelect: id => isAllowed(id) && isScopeObject(getObject(id)),
  });

  const [treeState] = useState(() => {
    const parents = selection.parents;
    return new MetadataMap<string, ITreeNodeState>(id => ({
      expanded: parents.has(id) || id === rootId,
      selected: false,
      showInFilter: false,
    }));
  });

  const filter = useScopeFilter(rootId, getChildren);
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
    rootId,
    externalState: treeState,
    getNode(id) {
      if (id.startsWith(MORE_PREFIX)) {
        return { name: translate('ui_load_more'), leaf: true };
      }

      const node = getObject(id);

      return {
        name: node?.name || id,
        icon: node && `platform:/plugin/org.jkiss.dbeaver.model/icons/tree/${icons[node.type]}.svg`,
        leaf: node && isScopeLeaf(node),
      };
    },
    getParent: id => (id.startsWith(MORE_PREFIX) ? id.slice(MORE_PREFIX.length) : getPathParent(id)),
    getChildren(id) {
      const children = getChildren(id).map(node => node.id);

      return hasMorePagesForResourceKey(aiScopeResource, getKey(id)) ? [...children, MORE_PREFIX + id] : children;
    },
    childrenTransformers: [
      (_, id, children) => children.filter(child => child.startsWith(MORE_PREFIX) || !filter.result || filter.result.visible.has(child)),
    ],
    stateTransformers: [(_, id, state) => (filter.result?.expanded.has(id) ? { ...state, expanded: true } : state)],
    async load(id) {
      if (allowedIds?.length === 0) {
        return;
      }

      const more = id.startsWith(MORE_PREFIX);

      try {
        await aiScopeResource.loadPage(getKey(more ? id.slice(MORE_PREFIX.length) : id), more);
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
          onClick={() => resolveDialog(getScopeSelectionRoots([...selection.selectedIds].filter(isAllowed), getPathParents).sort())}
        >
          {translate('ui_apply')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
