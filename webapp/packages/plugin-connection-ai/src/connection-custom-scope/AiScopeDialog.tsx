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
import { NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { Tree, useTreeData, type INodeRenderer, type ITreeNodeState } from '@cloudbeaver/plugin-navigation-tree';

import { useAiScopeSelection } from './useAiScopeSelection.js';
import { AiScopeContext } from './AiScopeContext.js';
import { AiScopeResource } from './AiScopeResource.js';
import { AiScopeNode } from './AiScopeNode.js';
import { AiScopeMoreNode } from './AiScopeMoreNode.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';
import { useScopeFilter } from './useScopeFilter.js';
import { AiScopeFilterMenu } from './AiScopeFilterMenu.js';
import type { IAiScopeDialogPayload } from './IAiScopeDialogPayload.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, string[]> = observer(function AiScopeDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const graphQLService = useService(GraphQLService);
  const navTreeSettingsService = useService(NavTreeSettingsService);
  const notificationService = useService(NotificationService);
  const [scope] = useState(() => new AiScopeResource(graphQLService.sdk.getAiScopeObjects, payload, navTreeSettingsService.childrenLimit));

  const [treeState] = useState(() => {
    const parents = new Set(payload.selectedIds.filter(scope.isAllowed).flatMap(scope.getParents));
    return new MetadataMap<string, ITreeNodeState>(id => ({
      expanded: parents.has(id) || id === payload.rootId,
      selected: false,
      showInFilter: false,
    }));
  });

  const selection = useAiScopeSelection({
    selectedIds: payload.selectedIds.filter(scope.isAllowed),
    getParents: scope.getParents,
    canSelect: id => scope.isAllowed(id) && isScopeObject(scope.nodes.get(id)),
  });

  const filter = useScopeFilter(payload.rootId, scope);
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

      const node = scope.nodes.get(id)!;

      return { name: node.name || node.uri, leaf: isScopeLeaf(node) };
    },
    getParent: id => (id.startsWith(MORE_PREFIX) ? id.slice(MORE_PREFIX.length) : (scope.nodes.get(id)?.parentId ?? null)),
    getChildren(id) {
      const node = scope.nodes.get(id);

      if (!node || isScopeLeaf(node) || !scope.isVisible(id)) {
        return [];
      }

      const children = scope.getChildren(id);

      return scope.hasMore(id) ? [...children, MORE_PREFIX + id] : children;
    },
    childrenTransformers: [
      (_, id, children) => children.filter(child => child.startsWith(MORE_PREFIX) || !filter.result || filter.result.visible.has(child)),
    ],
    stateTransformers: [(_, id, state) => (filter.result?.expanded.has(id) ? { ...state, expanded: true } : state)],
    async load(id) {
      const node = scope.nodes.get(id);

      if (id.startsWith(MORE_PREFIX) || !scope.isVisible(id) || (node && isScopeLeaf(node))) {
        return;
      }

      try {
        await scope.load(id);
      } catch (exception: any) {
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
          <AiScopeContext value={scope}>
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
          </AiScopeContext>
        </div>
      </CommonDialogBody>
      <CommonDialogFooter className="tw:flex tw:justify-between">
        <Button type="button" variant="secondary" onClick={() => rejectDialog()}>
          {translate('ui_processing_cancel')}
        </Button>
        <Button
          type="button"
          onClick={() => resolveDialog(getScopeSelectionRoots([...selection.selectedIds].filter(scope.isAllowed), scope.getParents).sort())}
        >
          {translate('ui_apply')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
