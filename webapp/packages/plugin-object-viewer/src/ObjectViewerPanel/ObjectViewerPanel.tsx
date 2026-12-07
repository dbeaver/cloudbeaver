/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';

import { Loader, SContext, type StyleRegistry, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import { useConnectionReadStatus, useConnectionSnapshot } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { TabList, TabPanel, TabsState, TabStyles, useTabLocalState } from '@cloudbeaver/core-ui';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { ConnectionShieldLazy } from '@cloudbeaver/plugin-connections';
import { NavigationTabsService, type TabHandlerPanelComponent } from '@cloudbeaver/plugin-navigation-tabs';
import { useNavigationNodeQuery } from '@cloudbeaver/plugin-navigation-tree';

import type { IObjectViewerTabState } from '../IObjectViewerTabState.js';
import { DBObjectPagePanel } from '../ObjectPage/DBObjectPagePanel.js';
import { DBObjectPageService } from '../ObjectPage/DBObjectPageService.js';
import { DBObjectPageTab } from '../ObjectPage/DBObjectPageTab.js';
import ObjectViewerPanelTab from './shared/ObjectViewerPanelTab.module.css';

const tabsRegistry: StyleRegistry = [
  [
    TabStyles,
    {
      mode: 'append',
      styles: [ObjectViewerPanelTab],
    },
  ],
];

export const ObjectViewerPanel: TabHandlerPanelComponent<IObjectViewerTabState> = observer(function ObjectViewerPanel({ tab }) {
  const translate = useTranslate();
  const dbObjectPageService = useService(DBObjectPageService);
  const navigationTabsService = useService(NavigationTabsService);
  const innerTabState = useTabLocalState(() => new MetadataMap<string, any>());

  const objectId = tab.handlerState.objectId;
  const connectionKey = tab.handlerState.connectionKey || null;

  const connection = useConnectionSnapshot(connectionKey);
  const status = useConnectionReadStatus(connectionKey);
  const canRead = connection?.connected === true && status?.loaded === true && !status.outdated && !status.exception;
  const { node, loader } = useNavigationNodeQuery(canRead ? objectId : null, 'Ancestry');

  useEffect(() => {
    if (node) {
      navigationTabsService.mutateTab(tab, current => {
        current.handlerState.tabIcon = node.icon;
        current.handlerState.tabTitle = node.name;
      });
    }
  }, [navigationTabsService, node, tab, tab.handlerState]);

  const pages = dbObjectPageService.orderedPages;

  if (tab.handlerState.error) {
    return <TextPlaceholder>{translate('plugin_object_viewer_error')}</TextPlaceholder>;
  }

  return (
    <ConnectionShieldLazy connectionKey={connectionKey}>
      <Loader loader={false} state={loader}>
        {node ? (
          <TabsState currentTabId={tab.handlerState.pageId} localState={innerTabState}>
            <div className="tw:outline-none! tw:flex-1 tw:flex tw:flex-col tw:max-w-full">
              <TabList className="theme-background-background theme-text-text-primary-on-light">
                <SContext registry={tabsRegistry}>
                  {pages.map(page => (
                    <DBObjectPageTab key={page.key} tab={tab} page={page} onSelect={dbObjectPageService.selectPage} />
                  ))}
                </SContext>
              </TabList>
              {pages.map(page => (
                <TabPanel key={page.key} className="tw:flex-1 tw:flex tw:overflow-hidden tw:relative" tabId={page.key} lazy>
                  <DBObjectPagePanel tab={tab} page={page} />
                </TabPanel>
              ))}
            </div>
          </TabsState>
        ) : (
          <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>
        )}
      </Loader>
    </ConnectionShieldLazy>
  );
});
