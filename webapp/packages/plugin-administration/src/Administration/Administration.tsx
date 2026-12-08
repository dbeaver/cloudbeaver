/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense, useLayoutEffect, useRef } from 'react';

import {
  AdministrationItemService,
  AdministrationScreenService,
  filterOnlyActive,
  type IAdministrationItemRoute,
  AdministrationLoadingStatus,
} from '@cloudbeaver/core-administration';
import { Loader, s, SContext, SlideDialog, type StyleRegistry, ToolsActionStyles, ToolsPanelStyles, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { OptionsPanelService, TabList, TabListStyles, TabsState, VerticalTabsStyleRegistry } from '@cloudbeaver/core-ui';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { CaptureView } from '@cloudbeaver/core-view';
import { SupportService } from '@cloudbeaver/core-support';

import { AdministrationCaptureViewContext } from './AdministrationCaptureViewContext.js';
import { AdministrationItemResources } from './AdministrationItemResources.js';
import { AdministrationNavigationSkeleton } from './AdministrationNavigationSkeleton.js';
import { AdministrationViewService } from './AdministrationViewService.js';
import { DrawerItem } from './DrawerItem.js';
import { ItemContent } from './ItemContent.js';
import style from './shared/Administration.module.css';
import AdministrationStylesTabList from './shared/AdministrationTabList.module.css';
import AdministrationToolsPanelStyles from './shared/AdministrationToolsPanel.module.css';

interface Props {
  configurationWizard: boolean;
  activeScreen: IAdministrationItemRoute | null;
  onItemSelect: (name: string) => void;
}

const adminPageRegistry: StyleRegistry = [
  [
    ToolsPanelStyles,
    {
      mode: 'append',
      styles: [AdministrationToolsPanelStyles],
    },
  ],
  [
    ToolsActionStyles,
    {
      mode: 'append',
      styles: [AdministrationToolsPanelStyles],
    },
  ],
];

const tabsRegistry: StyleRegistry = [
  ...VerticalTabsStyleRegistry,
  [
    TabListStyles,
    {
      mode: 'append',
      styles: [AdministrationStylesTabList],
    },
  ],
];

export const Administration = observer<React.PropsWithChildren<Props>>(function Administration({
  configurationWizard,
  activeScreen,
  onItemSelect,
  children,
}) {
  const styles = useS(style);
  const contentRef = useRef<HTMLDivElement>(null);
  const administrationScreenService = useService(AdministrationScreenService);
  const administrationViewService = useService(AdministrationViewService);
  const administrationItemService = useService(AdministrationItemService);
  const optionsPanelService = useService(OptionsPanelService);
  const supportService = useService(SupportService);

  const OptionsPanel = optionsPanelService.getPanelComponent();
  const visibleItems = administrationItemService.getActiveItems(configurationWizard);
  const onlyActiveItem = administrationItemService.items.find(filterOnlyActive(configurationWizard));
  const loaders: ILoadableState[] = [];
  const requiredNavigationLoaders: ILoadableState[] = [];

  for (const item of administrationItemService.items) {
    const itemLoaders = item.getLoader?.();
    if (itemLoaders) {
      // An exclusive item can disable other navigation links.
      const target = !configurationWizard && item.isOnlyActive ? requiredNavigationLoaders : loaders;
      target.push(...[itemLoaders].flat());
    }
  }

  useLayoutEffect(() => {
    contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [activeScreen?.item]);

  function close() {
    optionsPanelService.close();
  }

  const SupportInstruction = supportService.supportInstruction?.();
  const navigationLoading = <AdministrationNavigationSkeleton />;
  const navigation = (
    <SContext registry={tabsRegistry}>
      <TabList aria-label="Administration items" data-dialog-persistent-element vertical>
        {visibleItems.map(item => (
          <DrawerItem
            key={item.name}
            item={item}
            configurationWizard={configurationWizard}
            disabled={!!(onlyActiveItem && onlyActiveItem.filterOnlyActive?.(configurationWizard, item) !== true)}
            onSelect={onItemSelect}
          />
        ))}

        {!configurationWizard && SupportInstruction && (
          <div className="tw:mt-auto tw:p-2">
            <Suspense fallback={<div className="tw:h-8" aria-hidden="true" />}>
              <SupportInstruction />
            </Suspense>
          </div>
        )}
      </TabList>
    </SContext>
  );

  const itemContent = <ItemContent activeScreen={activeScreen} configurationWizard={configurationWizard} />;

  return (
    <CaptureView view={administrationViewService} className={s(styles, { captureView: true })}>
      <AdministrationCaptureViewContext />
      {configurationWizard ? (
        <AdministrationItemResources loaders={loaders} />
      ) : (
        <Suspense fallback={null}>
          <AdministrationItemResources loaders={loaders} />
        </Suspense>
      )}
      <TabsState currentTabId={activeScreen?.item} localState={administrationScreenService.itemState} orientation="vertical">
        {configurationWizard ? (
          navigation
        ) : (
          <Suspense fallback={navigationLoading}>
            <AdministrationItemResources loaders={requiredNavigationLoaders} fallback={navigationLoading}>
              {navigation}
            </AdministrationItemResources>
          </Suspense>
        )}
        <div ref={contentRef} className={s(styles, { contentContainer: true })}>
          {children}
          <SContext registry={adminPageRegistry}>
            <div className={s(styles, { container: true })}>
              <div className={s(styles, { mainContent: true })}>
                {configurationWizard ? itemContent : <Suspense fallback={null}>{itemContent}</Suspense>}
              </div>
              <SlideDialog open={optionsPanelService.active} onClose={close}>
                <div className={s(styles, { content: true })}>
                  {configurationWizard ? (
                    <OptionsPanel />
                  ) : (
                    <Loader fallback={<AdministrationLoadingStatus />} suspense>
                      <OptionsPanel />
                    </Loader>
                  )}
                </div>
              </SlideDialog>
            </div>
          </SContext>
        </div>
      </TabsState>
    </CaptureView>
  );
});
