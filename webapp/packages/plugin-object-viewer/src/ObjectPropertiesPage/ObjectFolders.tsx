/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useEffect } from 'react';

import { Button, Loader, SContext, type StyleRegistry, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import {
  type ITabData,
  TabList,
  TabListStyles,
  TabPanel,
  TabPanelStyles,
  TabsState,
  TabStyles,
  TabTitleStyles,
  useTabLocalState,
} from '@cloudbeaver/core-ui';
import { MetadataMap } from '@cloudbeaver/core-utils';
import type { ITab } from '@cloudbeaver/plugin-navigation-tabs';
import { NavNodeViewService, useNavigationNodes, useScopedChildren } from '@cloudbeaver/plugin-navigation-tree';

import type { IObjectViewerTabState } from '../IObjectViewerTabState.js';
import { FolderPanelRenderer } from './FolderPanelRenderer.js';
import { FolderTabRenderer } from './FolderTabRenderer.js';
import NavNodeTabStyle from './NavNodeTab.module.css';
import ObjectFoldersNavNodeTab from './shared/ObjectFoldersNavNodeTab.module.css';
import ObjectFoldersTab from './shared/ObjectFoldersTab.module.css';
import ObjectFoldersTabList from './shared/ObjectFoldersTabList.module.css';
import ObjectFoldersTabPanel from './shared/ObjectFoldersTabPanel.module.css';
import ObjectFoldersTabTitle from './shared/ObjectFoldersTabTitle.module.css';

interface IProps {
  tab: ITab<IObjectViewerTabState>;
}

const objectFoldersRegistry: StyleRegistry = [
  [
    NavNodeTabStyle,
    {
      mode: 'append',
      styles: [ObjectFoldersNavNodeTab],
    },
  ],
  [
    TabStyles,
    {
      mode: 'append',
      styles: [ObjectFoldersTab],
    },
  ],
  [
    TabListStyles,
    {
      mode: 'append',
      styles: [ObjectFoldersTabList],
    },
  ],
  [
    TabPanelStyles,
    {
      mode: 'append',
      styles: [ObjectFoldersTabPanel],
    },
  ],
  [
    TabTitleStyles,
    {
      mode: 'append',
      styles: [ObjectFoldersTabTitle],
    },
  ],
];

export const ObjectFolders = observer<IProps>(function ObjectFolders({ tab }) {
  const translate = useTranslate();
  const navNodeManagerService = useService(NavNodeManagerService);
  const navNodeViewService = useService(NavNodeViewService);
  const innerTabState = useTabLocalState(() => new MetadataMap<string, any>());

  const nodeId = tab.handlerState.objectId;
  const parentId = tab.handlerState.parentId;
  const parents = tab.handlerState.parents;
  const selectedFolder = tab.handlerState.folderId;
  const { children, listing, view, loader } = useScopedChildren(nodeId);
  const { getNode } = useNavigationNodes();
  const folders = navNodeViewService.getFolders(nodeId, children, getNode) ?? [];
  const membershipKnown = view?.complete && view.generation !== null && !view.stale && !view.waiting && !view.failure;
  const replacement = membershipKnown && !folders.includes(selectedFolder) ? folders[0] : undefined;
  const folderId = replacement ?? selectedFolder;
  const hasMore = view?.complete === false;

  function loadMore() {
    void listing?.loadMore().catch(() => {});
  }

  function openFolder(tabData: ITabData) {
    if (tabData.tabId === folderId) {
      return;
    }

    navNodeManagerService.navToNode(nodeId, parentId, tabData.tabId);
  }

  useEffect(() => {
    if (replacement && listing?.view === view && tab.handlerState.folderId === selectedFolder && tab.handlerState.objectId === nodeId) {
      void navNodeManagerService.navToNode(nodeId, parentId, replacement);
    }
  }, [listing, navNodeManagerService, nodeId, parentId, replacement, selectedFolder, tab, view]);

  const more = hasMore && (
    <Button disabled={view.waiting || view.stale || !!view.failure} onClick={loadMore}>
      {translate('ui_load_more')}
    </Button>
  );

  return (
    <Loader loader={false} state={loader}>
      {folders.length > 0 ? (
        <TabsState currentTabId={folderId} orientation="vertical" localState={innerTabState} lazy onChange={openFolder}>
          <SContext registry={objectFoldersRegistry}>
            <div className="theme-border-color-background tw:border-r tw:border-t">
              <TabList aria-label="Object folders" className="tw:border-none!" vertical>
                {folders.map(folderId => (
                  <FolderTabRenderer key={folderId} nodeId={nodeId} folderId={folderId} parents={parents} />
                ))}
              </TabList>
              {more}
            </div>
            {folders.map(folderId => (
              <TabPanel key={folderId} className="theme-background-surface" tabId={folderId}>
                <FolderPanelRenderer key={folderId} nodeId={nodeId} folderId={folderId} parents={parents} />
              </TabPanel>
            ))}
          </SContext>
        </TabsState>
      ) : (
        more || <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>
      )}
    </Loader>
  );
});
