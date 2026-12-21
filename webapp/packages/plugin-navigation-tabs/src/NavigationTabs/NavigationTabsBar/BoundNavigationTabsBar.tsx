/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactElement } from 'react';

import { Loader, SContext, type StyleRegistry, useActiveIdentityChange, useExecutor } from '@cloudbeaver/core-blocks';
import { type ITabData, TabList, TabMenuBindingScope, TabPanel, TabsState, TabStyles } from '@cloudbeaver/core-ui';
import { CaptureView, type IMenuBinding } from '@cloudbeaver/core-view';
import { clsx } from '@dbeaver/ui-kit';

import type { INavigationTabsBarBinding } from './navigationTabsBarBinding.js';
import NavigationTabsBarTab from './shared/NavigationTabsBarTab.module.css';
import { TabHandlerPanel } from './Tabs/TabHandlerPanel.js';
import { TabHandlerTab } from './Tabs/TabHandlerTab.js';
import { NavigationWelcomeScreen } from './NavigationWelcomeScreen.js';
import { NavigationTabsConnectionTypeLoader } from './NavigationTabsConnectionTypeLoader.js';

interface Props {
  className?: string;
  binding: INavigationTabsBarBinding;
  menuBinding?: IMenuBinding;
}

const tabsRegistry: StyleRegistry = [
  [
    TabStyles,
    {
      mode: 'append',
      styles: [NavigationTabsBarTab],
    },
  ],
];

export function BoundNavigationTabsBar({ className, binding, menuBinding }: Props): ReactElement {
  const { navigationTabsService, subscribe, getSnapshot, restoreTabs, subscribeRestoring, getRestoring } = binding;
  const { tabIds, tabs, currentTabId, hasMultipleRows } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const containerRef = useRef<HTMLDivElement>(null);
  // TODO: we get exception when after closing the restored page trying to open another
  //       it's related to hooks order and state restoration
  const restoring = useSyncExternalStore(subscribeRestoring, getRestoring, getRestoring);

  const handleSelect = useCallback((tabId: string) => navigationTabsService.selectTab(tabId), [navigationTabsService]);
  const handleClose = useCallback((tabId: string) => navigationTabsService.closeTab(tabId), [navigationTabsService]);

  const unloadTabs = useCallback(() => {
    navigationTabsService.unloadTabs();
  }, [navigationTabsService]);

  function handleTabChange(tab: ITabData<any>) {
    handleSelect(tab.tabId);
  }

  const handleReorder = useCallback(
    (draggedTabId: string, targetTabId: string, position: 'before' | 'after') => {
      navigationTabsService.reorderTab(draggedTabId, {
        tabId: targetTabId,
        position,
      });
    },
    [navigationTabsService],
  );

  const restore = useCallback(() => {
    unloadTabs();
    void restoreTabs();
  }, [unloadTabs, restoreTabs]);

  useActiveIdentityChange(restore);

  useExecutor({
    executor: navigationTabsService.onStateUpdate,
    postHandlers: [unloadTabs, restoreTabs],
  });

  useExecutor({
    executor: navigationTabsService.onTabSelect,
    handlers: [
      function handleTabSelect(tab) {
        requestAnimationFrame(() => {
          const target = containerRef.current?.querySelector<HTMLElement>(`[data-id="${tab.id}"]`);
          target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
      },
    ],
  });

  useEffect(restore, [restore]);

  return (
    <>
      <NavigationTabsConnectionTypeLoader />
      {renderContent()}
    </>
  );

  function renderContent() {
    if (tabIds.length === 0) {
      return <NavigationWelcomeScreen container={navigationTabsService.welcomeContainer} />;
    }

    return (
      <CaptureView view={navigationTabsService} className={clsx('tw:flex-1 tw:flex tw:overflow-auto', className)}>
        <Loader loading={restoring}>
          <TabsState
            currentTabId={currentTabId}
            reorderStateKey="navigation-tabs-bar"
            tabList={tabIds}
            enabledBaseActions
            enabledContextMenu
            autoSelect
            onChange={handleTabChange}
            onReorder={handleReorder}
          >
            <div ref={containerRef} className="tw:outline-none! tw:flex-1 tw:flex tw:flex-col tw:max-w-full">
              <TabList
                className={clsx(
                  'tw:overflow-auto tw:max-w-full theme-background-secondary theme-text-on-secondary',
                  hasMultipleRows && 'tw:flex-wrap',
                )}
              >
                <TabMenuBindingScope binding={menuBinding}>
                  <SContext registry={tabsRegistry}>
                    {tabs.map(({ tab, tabId, handlerId }) => (
                      <TabHandlerTab
                        key={tabId}
                        tab={tab}
                        handlerId={handlerId}
                        source={navigationTabsService}
                        onSelect={handleSelect}
                        onClose={handleClose}
                      />
                    ))}
                  </SContext>
                </TabMenuBindingScope>
              </TabList>
              {tabs.map(({ tab, tabId, handlerId }) => (
                <TabPanel key={tabId} className="tw:flex-1 tw:flex tw:overflow-hidden tw:relative" tabId={tabId} lazy>
                  {() => <TabHandlerPanel tab={tab} handlerId={handlerId} source={navigationTabsService} />}
                </TabPanel>
              ))}
            </div>
          </TabsState>
        </Loader>
      </CaptureView>
    );
  }
}
