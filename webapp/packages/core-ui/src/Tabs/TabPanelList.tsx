/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type ReactNode, useContext } from 'react';

import { Loader } from '@cloudbeaver/core-blocks';

import { generateTabElement } from './generateTabElement.js';
import { TabPanel } from './TabPanel.js';
import type { ITabInfo } from './TabsContainer/ITabsContainer.js';
import { TabsContext } from './TabsContext.js';

export interface TabPanelListProps {
  contents?: boolean;
  className?: string;
  getLoadingSlot?: (tabId: string) => ReactNode;
}

export const TabPanelList = observer<React.PropsWithChildren<TabPanelListProps>>(function TabPanelList({
  contents,
  children,
  className,
  getLoadingSlot,
}) {
  const state = useContext(TabsContext);

  if (!state) {
    throw new Error('Tabs context was not provided');
  }

  if (!state.container) {
    throw new Error('Tabs container should be provided for TabPanelList');
  }

  function renderPanel(tabInfo: ITabInfo, key: string) {
    const Panel = tabInfo.panel();
    return <Panel tabId={key} {...state?.props} />;
  }

  function renderLoadingSlot(tabInfo: ITabInfo, key: string) {
    const LoadingPanel = tabInfo.loadingPanel?.();
    const fallback = getLoadingSlot?.(key);

    if (!LoadingPanel) {
      return fallback;
    }

    return (
      <Loader suspense fallback={fallback}>
        <LoadingPanel />
      </Loader>
    );
  }

  const displayed = state.container.getDisplayed(state.props);

  return (
    <>
      {displayed
        .map(
          generateTabElement(
            (tabInfo, key) => (
              <TabPanel key={key} tabId={key} contents={contents} className={className} loadingSlot={renderLoadingSlot(tabInfo, key)}>
                {renderPanel(tabInfo, key)}
              </TabPanel>
            ),
            state.props,
          ),
        )
        .flat()}
      {children}
    </>
  );
});
