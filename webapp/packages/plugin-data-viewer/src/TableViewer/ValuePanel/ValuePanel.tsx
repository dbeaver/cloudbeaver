/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useSyncExternalStore } from 'react';

import { s, SContext, type StyleRegistry, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { TabList, TabPanelList, TabPanelStyles, TabsState, TabStyles } from '@cloudbeaver/core-ui';

import type { DataPresentationComponent } from '../../DataPresentationService.js';
import { DataValuePanelService } from './DataValuePanelService.js';
import styles from './shared/ValuePanel.module.css';
import ValuePanelEditorTabPanel from './shared/ValuePanelEditorTabPanel.module.css';
import ValuePanelEditorTabs from './shared/ValuePanelEditorTabs.module.css';
import ValuePanelTab from './shared/ValuePanelTab.module.css';
import { IDatabaseDataSelectAction } from '../../DatabaseDataModel/Actions/IDatabaseDataSelectAction.js';
import { IDatabaseDataResultAction } from '../../DatabaseDataModel/Actions/IDatabaseDataResultAction.js';
import { IDatabaseDataFormatAction } from '../../DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import type { IGridDataKey } from '../../DatabaseDataModel/Actions/Grid/IGridDataKey.js';
import { ResultPresentationState } from '../../DatabaseDataModel/ResultPresentationState.js';
import { useContentType } from '../../ValuePanelPresentation/TextValue/useContentType.js';

const tabListRegistry: StyleRegistry = [[TabStyles, { mode: 'append', styles: [ValuePanelTab] }]];

const tabPanelListRegistry: StyleRegistry = [
  [TabStyles, { mode: 'append', styles: [ValuePanelEditorTabs] }],
  [TabPanelStyles, { mode: 'append', styles: [ValuePanelEditorTabPanel] }],
];

export const ValuePanel: DataPresentationComponent = observer(function ValuePanel({ dataFormat, model, resultIndex }) {
  const dataValuePanelService = useService(DataValuePanelService);
  const selectAction = model.source.tryGetAction(resultIndex, IDatabaseDataSelectAction);
  const dataResultAction = model.source.tryGetAction(resultIndex, IDatabaseDataResultAction);
  const activeElements = selectAction?.getActiveElements() as IGridDataKey[] | undefined;
  const activeElement = activeElements?.[0];
  const elementKey = activeElement === undefined ? null : (dataResultAction?.getIdentifier(activeElement) ?? null);
  const style = useS(styles);

  const state = model.source.getAction(resultIndex, ResultPresentationState).valuePanel(elementKey);
  const selectedTabId = useSyncExternalStore(state.subscribe, state.getSnapshot, state.getSnapshot);
  const displayed = dataValuePanelService.getDisplayed({ dataFormat, model, resultIndex });

  const currentTabId = useContentType({
    model: model as any,
    currentContentType: selectedTabId,
    elementKey: activeElement,
    formatAction: model.source.tryGetAction(resultIndex, IDatabaseDataFormatAction),
    displayed,
  });

  return (
    <TabsState
      currentTabId={currentTabId}
      container={dataValuePanelService.tabs}
      dataFormat={dataFormat}
      model={model}
      resultIndex={resultIndex}
      localState={state.tabsState}
      lazy
      onChange={tab => state.setCurrentTabId(tab.tabId)}
    >
      <SContext registry={tabListRegistry}>
        <TabList className={s(style, { tabList: true })} underline />
      </SContext>
      <SContext registry={tabPanelListRegistry}>
        <TabPanelList />
      </SContext>
    </TabsState>
  );
});
