/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef } from 'react';

import {
  AdministrationItemService,
  AdministrationScreenService,
  filterOnlyActive,
  type IAdministrationItemRoute,
} from '@cloudbeaver/core-administration';
import { AdministrationFormLoading, AdministrationPageSkeleton, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import {
  LoaderFallbackContext,
  s,
  SContext,
  SlideDialog,
  type StyleRegistry,
  ToolsActionStyles,
  ToolsPanelStyles,
  useAutoLoad,
  useS,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { OptionsPanelService, TabList, TabListStyles, TabsState, VerticalTabsStyleRegistry } from '@cloudbeaver/core-ui';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { CaptureView } from '@cloudbeaver/core-view';
import { SupportService } from '@cloudbeaver/core-support';

import { ADMINISTRATION_SERVER_CONFIGURATION_ITEM } from '../ConfigurationWizard/ServerConfiguration/ADMINISTRATION_SERVER_CONFIGURATION_ITEM.js';
import { ServerConfigurationPageSkeleton } from '../ConfigurationWizard/ServerConfiguration/ServerConfigurationPageSkeleton.js';
import { AdministrationCaptureViewContext } from './AdministrationCaptureViewContext.js';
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

const pageFallbacks = {
  block: <AdministrationPageSkeleton />,
  inline: <AdministrationSkeleton className="tw:h-9 tw:w-24" />,
};
const serverConfigurationFallbacks = { ...pageFallbacks, block: <ServerConfigurationPageSkeleton /> };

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
  const loaders = administrationItemService.items.reduce<ILoadableState[]>((acc, item) => [...acc, item.getLoader?.() || []].flat(), []);

  useAutoLoad(Administration, loaders);

  useLayoutEffect(() => {
    contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [activeScreen?.item]);

  function close() {
    optionsPanelService.close();
  }

  const SupportInstruction = supportService.supportInstruction?.();
  const fallback = activeScreen?.item === ADMINISTRATION_SERVER_CONFIGURATION_ITEM ? serverConfigurationFallbacks : pageFallbacks;

  return (
    <CaptureView view={administrationViewService} className={s(styles, { captureView: true })}>
      <AdministrationCaptureViewContext />
      <TabsState currentTabId={activeScreen?.item} localState={administrationScreenService.itemState} orientation="vertical">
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
                <SupportInstruction />
              </div>
            )}
          </TabList>
        </SContext>
        <div ref={contentRef} className={s(styles, { contentContainer: true })}>
          {children}
          <SContext registry={adminPageRegistry}>
            <div className={s(styles, { container: true })}>
              <div className={s(styles, { mainContent: true })}>
                <LoaderFallbackContext.Provider value={configurationWizard ? undefined : fallback}>
                  <ItemContent activeScreen={activeScreen} configurationWizard={configurationWizard} loadingSlot={fallback.block} />
                </LoaderFallbackContext.Provider>
              </div>
              <SlideDialog open={optionsPanelService.active} onClose={close}>
                <div className={s(styles, { content: true })}>
                  {configurationWizard ? (
                    <OptionsPanel />
                  ) : (
                    <AdministrationFormLoading>
                      <OptionsPanel />
                    </AdministrationFormLoading>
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
