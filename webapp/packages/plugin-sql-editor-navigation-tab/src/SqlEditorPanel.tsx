/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_TAB_ID, useTab } from '@cloudbeaver/core-ui';
import { useCaptureViewContext } from '@cloudbeaver/core-view';
import { NavigationTabsService, type TabHandlerPanelProps, useTabDraft } from '@cloudbeaver/plugin-navigation-tabs';
import {
  DATA_CONTEXT_SQL_EDITOR_STATE,
  type ISqlEditorTabState,
  type SqlDataSourceAccess,
  SqlEditor,
  type SqlEditorModelAccess,
  type SqlEditorServiceAccess,
} from '@cloudbeaver/plugin-sql-editor';

import { bindSqlEditorTabMutation } from './bindSqlEditorTabMutation.js';

interface ISqlEditorPanelProps extends TabHandlerPanelProps<ISqlEditorTabState> {
  models: SqlEditorModelAccess;
  dataSources: SqlDataSourceAccess;
  editorService: SqlEditorServiceAccess;
}

export const SqlEditorPanel = observer<ISqlEditorPanelProps>(function SqlEditorPanel({ tab, models, dataSources, editorService }) {
  const baseTab = useTab(tab.id);
  const navigationTabsService = useService(NavigationTabsService);
  const handlerState = useTabDraft(navigationTabsService, tab);
  const mutateResultTabs = useMemo(
    () => bindSqlEditorTabMutation(navigationTabsService, tab, handlerState),
    [handlerState, navigationTabsService, tab],
  );

  useCaptureViewContext((context, id) => {
    if (baseTab.selected) {
      context.set(DATA_CONTEXT_TAB_ID, tab.id, id);
      context.set(DATA_CONTEXT_SQL_EDITOR_STATE, handlerState, id);
    }
  });

  // const navigatorService = useService(SqlEditorNavigatorService);

  // const handleOpen = ({ tabId }: ITabData<any>) => navigatorService.openEditorResult(editorId, tabId);
  // const handleClose = ({ tabId }: ITabData<any>) => navigatorService.closeEditorResult(editorId, tabId);

  if (!baseTab.selected) {
    return null;
  }

  return (
    <SqlEditor state={handlerState} mutateResultTabs={mutateResultTabs} models={models} dataSources={dataSources} editorService={editorService} />
  );
});
