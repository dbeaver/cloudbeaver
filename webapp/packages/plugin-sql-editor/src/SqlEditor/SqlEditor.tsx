/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext, useEffect, useMemo, useSyncExternalStore } from 'react';

import { getComputed, s, SContext, type StyleRegistry, useS, useSplit } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type ITabData, TabList, TabListStyles, TabPanelList, TabsState, TabStyles } from '@cloudbeaver/core-ui';
import { useCaptureViewContext } from '@cloudbeaver/core-view';
import { createConnectionParam, useConnectionTypeColor } from '@cloudbeaver/core-connections';

import { type ISqlEditorModeProps, SqlEditorModeService } from '../SqlEditorModeService.js';
import { DATA_CONTEXT_SQL_RESULT_TAB_BINDING } from '../SqlResultTabs/DATA_CONTEXT_SQL_RESULT_TAB_BINDING.js';
import { SqlResultTabBindingContext } from '../SqlResultTabs/SqlResultTabBindingContext.js';
import { DATA_CONTEXT_SQL_EDITOR_DATA } from './DATA_CONTEXT_SQL_EDITOR_DATA.js';
import type { ISqlEditorProps } from './ISqlEditorProps.js';
import styles from './shared/SqlEditor.module.css';
import SqlEditorTab from './shared/SqlEditorTab.module.css';
import SqlEditorTabList from './shared/SqlEditorTabList.module.css';
import { SqlEditorModeDraft } from './SqlEditorModeDraft.js';
import { SQLEditorActions } from './SQLEditorActions.js';
import { useSqlEditor } from './useSqlEditor.js';
import { useActiveQuery } from './useActiveQuery.js';

const sqlEditorRegistry: StyleRegistry = [
  [TabListStyles, { mode: 'append', styles: [SqlEditorTabList] }],
  [TabStyles, { mode: 'append', styles: [SqlEditorTab] }],
];

export const SqlEditor = observer<ISqlEditorProps>(function SqlEditor({ state, className, models }) {
  const split = useSplit();
  const style = useS(styles, SqlEditorTab);
  const sqlEditorModeService = useService(SqlEditorModeService);
  const resultTabBinding = useContext(SqlResultTabBindingContext);

  const modeState = state.modeState;
  const mutate = resultTabBinding?.mutate;
  const modeDraft = useMemo(() => new SqlEditorModeDraft(state, modeState, mutate), [state, modeState, mutate]);
  const selectedMode = useSyncExternalStore(modeDraft.subscribeSelection, modeDraft.getSelected, modeDraft.getSelected);
  const data = useSqlEditor(state, models, modeDraft, mutate);
  useActiveQuery(data);

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_SQL_EDITOR_DATA, data, id);
    context.set(DATA_CONTEXT_SQL_RESULT_TAB_BINDING, resultTabBinding ?? { state }, id);
  });

  function handleModeSelect(tab: ITabData<ISqlEditorModeProps>) {
    data.setModeId(tab.tabId);
  }

  const displayedEditors = getComputed(() => sqlEditorModeService.tabsContainer.getDisplayed({ state, data }).length);
  const isEditorEmpty = displayedEditors === 0;

  useEffect(() => {
    if (isEditorEmpty) {
      split.state.setDisable(true);
    } else if (split.state.disable) {
      split.state.setDisable(false);
    }
  }, [isEditorEmpty]);

  const context = data.dataSource?.executionContext;
  const connectionKey = context ? createConnectionParam(context.projectId, context.connectionId) : undefined;
  const typeColor = useConnectionTypeColor(connectionKey);

  return (
    <TabsState
      currentTabId={selectedMode}
      container={sqlEditorModeService.tabsContainer}
      localState={modeDraft}
      state={state}
      data={data}
      lazy
      onChange={handleModeSelect}
    >
      <SContext registry={sqlEditorRegistry}>
        <div className={s(style, { sqlEditor: true }, className)}>
          <SQLEditorActions data={data} state={state} style={{ background: typeColor }} />
          <TabPanelList />
          {displayedEditors > 1 ? (
            <div className={s(style, { tabs: true })} style={{ background: typeColor }}>
              <TabList vertical rotated />
            </div>
          ) : null}
        </div>
      </SContext>
    </TabsState>
  );
});
