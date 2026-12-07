/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { TableViewerLoader } from '@cloudbeaver/plugin-data-viewer';

import type { IResultTab, ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { SqlQueryResultService } from './SqlQueryResultService.js';
import { SqlResultRecordsContext } from './SqlResultRecordsContext.js';
import { mutateSqlResultTabs, type SqlResultTabMutation } from './SqlResultTabMutation.js';
import style from './SqlResultSetPanel.module.css';

interface Props {
  state: ISqlEditorTabState;
  resultTab: IResultTab;
  mutateResultTabs?: SqlResultTabMutation;
}

export const SqlResultSetPanel = observer<Props>(function SqlResultSetPanel({ state, resultTab, mutateResultTabs }) {
  useContext(SqlResultRecordsContext);
  const sqlQueryResultService = useService(SqlQueryResultService);
  const group = state.resultGroups.find(group => group.groupId === resultTab.groupId);
  const modelId = group?.modelId;

  function updatePresentation(update: Pick<Partial<IResultTab>, 'presentationId' | 'valuePresentationId'>) {
    mutateSqlResultTabs(state, mutateResultTabs, current => {
      if (mutateResultTabs?.observeRecords) {
        if (group?.modelId === modelId && current.resultGroups.find(candidate => candidate.groupId === resultTab.groupId) === group) {
          sqlQueryResultService.updateResultTab(current, resultTab.tabId, update, resultTab);
        }
      } else {
        sqlQueryResultService.updateResultTab(current, resultTab.tabId, update);
      }
    });
  }

  function onPresentationChange(presentationId: string) {
    updatePresentation({ presentationId });
  }

  function onValuePresentationChange(valuePresentationId: string | null) {
    updatePresentation({ valuePresentationId });
  }

  if (!group) {
    throw new Error('Result group not found');
  }

  return (
    <TableViewerLoader
      className={style['tableViewerLoader']}
      tableId={group.modelId}
      resultIndex={resultTab.indexInResultSet}
      presentationId={resultTab.presentationId}
      valuePresentationId={resultTab.valuePresentationId}
      onPresentationChange={onPresentationChange}
      onValuePresentationChange={onValuePresentationChange}
    />
  );
});
