/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

import {
  AdministrationItemService,
  AdministrationScreenService,
  filterOnlyActive,
  type IAdministrationItemRoute,
} from '@cloudbeaver/core-administration';
import { s, SContext, SlideDialog, type StyleRegistry, ToolsActionStyles, ToolsPanelStyles, useAutoLoad, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { OptionsPanelService, TabList, TabListStyles, TabsState, VerticalTabsStyleRegistry } from '@cloudbeaver/core-ui';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { CaptureView, type IView } from '@cloudbeaver/core-view';
import { SupportService } from '@cloudbeaver/core-support';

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

export type SupportInstructionReader = () => React.FC | undefined;
export type AdministrationItems = Pick<AdministrationItemService, 'items' | 'getActiveItems'>;
export type AdministrationTabStateSource = Pick<AdministrationScreenService, 'itemState'>;
export type AdministrationOptionsPanel = Pick<OptionsPanelService, 'subscribe' | 'getSnapshot' | 'close'>;
export type AdministrationView = IView<IAdministrationItemRoute | null>;

function useLegacyAdministrationItems(): AdministrationItems {
  return useService(AdministrationItemService);
}

function useLegacyAdministrationTabState(): AdministrationTabStateSource {
  return useService(AdministrationScreenService);
}

function useLegacyOptionsPanel(): AdministrationOptionsPanel {
  return useService(OptionsPanelService);
}

function useLegacyAdministrationView(): AdministrationView {
  return useService(AdministrationViewService);
}

export function createAdministration(
  useSupportInstructionReader: () => SupportInstructionReader,
  useLoad = useAutoLoad,
  useItems = useLegacyAdministrationItems,
  Content: typeof ItemContent = ItemContent,
  useTabStateSource = useLegacyAdministrationTabState,
  useOptionsPanel = useLegacyOptionsPanel,
  useAdministrationView = useLegacyAdministrationView,
  CaptureRouteContext: typeof AdministrationCaptureViewContext = AdministrationCaptureViewContext,
  Drawer: typeof DrawerItem = DrawerItem,
): React.FC<React.PropsWithChildren<Props>> {
  return observer<React.PropsWithChildren<Props>>(function Administration({ configurationWizard, activeScreen, onItemSelect, children }) {
    const styles = useS(style);
    const contentRef = useRef<HTMLDivElement>(null);
    const tabStateSource = useTabStateSource();
    const administrationView = useAdministrationView();
    const administrationItemService = useItems();
    const optionsPanelService = useOptionsPanel();
    const readSupportInstruction = useSupportInstructionReader();

    const { active, panelComponent } = useSyncExternalStore(
      optionsPanelService.subscribe,
      optionsPanelService.getSnapshot,
      optionsPanelService.getSnapshot,
    );

    const OptionsPanel = panelComponent === null ? () => null : panelComponent();
    const visibleItems = administrationItemService.getActiveItems(configurationWizard);
    const onlyActiveItem = administrationItemService.items.find(filterOnlyActive(configurationWizard));
    const loaders = administrationItemService.items.reduce<ILoadableState[]>((acc, item) => [...acc, item.getLoader?.() || []].flat(), []);

    useLoad(Administration, loaders);

    useLayoutEffect(() => {
      contentRef.current?.scrollTo({ top: 0, left: 0 });
    }, [activeScreen?.item]);

    function close() {
      optionsPanelService.close();
    }

    const SupportInstruction = readSupportInstruction();

    return (
      <CaptureView view={administrationView} className={s(styles, { captureView: true })}>
        <CaptureRouteContext />
        <TabsState currentTabId={activeScreen?.item} localState={tabStateSource.itemState} orientation="vertical">
          <SContext registry={tabsRegistry}>
            <TabList aria-label="Administration items" data-dialog-persistent-element vertical>
              {visibleItems.map(item => (
                <Drawer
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
                  <Content activeScreen={activeScreen} configurationWizard={configurationWizard} />
                </div>
                <SlideDialog open={active} onClose={close}>
                  <div className={s(styles, { content: true })}>
                    <OptionsPanel />
                  </div>
                </SlideDialog>
              </div>
            </SContext>
          </div>
        </TabsState>
      </CaptureView>
    );
  });
}

export const Administration = createAdministration(function useLegacySupportInstructionReader() {
  const supportService = useService(SupportService);

  return () => supportService.supportInstruction?.();
});
