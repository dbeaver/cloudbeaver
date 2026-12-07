/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import { Loader, Pane, ResizerControls, s, Split, useS, useSplitUserState } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CaptureView } from '@cloudbeaver/core-view';

import type { ISqlEditorTabState } from './ISqlEditorTabState.js';
import { useScopedSqlDataSource } from './SqlDataSource/useSqlDataSource.js';
import style from './SqlEditor.module.css';
import { LegacySqlEditorLoader, SqlEditorLoader } from './SqlEditor/SqlEditorLoader.js';
import type { SqlEditorModelAccess } from './SqlEditorModel/SqlEditorModelService.js';
import { SqlEditorOpenOverlay } from './SqlEditorOpenOverlay.js';
import { SqlEditorStatusBar } from './SqlEditorStatusBar.js';
import { SqlEditorView } from './SqlEditorView.js';
import { SqlResultTabs } from './SqlResultTabs/SqlResultTabs.js';
import type { SqlResultTabMutation } from './SqlResultTabs/SqlResultTabMutation.js';
import { SqlResultTabBindingContext } from './SqlResultTabs/SqlResultTabBindingContext.js';
import { useDataSource } from './useDataSource.js';
import { SqlEditorConnectionBar } from './SqlEditorConnectionBar.js';

export interface ISqlEditorLayoutProps {
  state: ISqlEditorTabState;
  mutateResultTabs?: SqlResultTabMutation;
  models?: SqlEditorModelAccess;
}

export const SqlEditorLayout = observer<ISqlEditorLayoutProps>(function SqlEditorLayout({ state, mutateResultTabs, models }) {
  const styles = useS(style);
  const sqlEditorView = useService(SqlEditorView);
  const dataSource = useScopedSqlDataSource(state.editorId);
  const resultTabBinding = useMemo(() => ({ state, mutate: mutateResultTabs }), [state, mutateResultTabs]);

  useDataSource(dataSource);
  const splitState = useSplitUserState(`sql-editor-${dataSource?.sourceKey ?? 'default'}`);

  const opened = dataSource?.isOpened() || false;

  return (
    <Loader suspense>
      <SqlResultTabBindingContext.Provider value={resultTabBinding}>
        <CaptureView className={s(styles, { captureView: true })} view={sqlEditorView}>
          {opened && <SqlEditorConnectionBar state={state} />}
          <Split {...splitState} split="horizontal" sticky={30}>
            <Pane className={s(styles, { pane: true })} basis="50%" main>
              {models ? <SqlEditorLoader state={state} models={models} /> : <LegacySqlEditorLoader state={state} />}
            </Pane>
            <ResizerControls />
            <Pane className={s(styles, { pane: true })}>
              <Loader suspense>
                <SqlResultTabs state={state} mutateResultTabs={mutateResultTabs} />
              </Loader>
            </Pane>
          </Split>
          {!opened && <SqlEditorOpenOverlay dataSource={dataSource} />}
          <SqlEditorStatusBar dataSource={dataSource} />
        </CaptureView>
      </SqlResultTabBindingContext.Provider>
    </Loader>
  );
});
