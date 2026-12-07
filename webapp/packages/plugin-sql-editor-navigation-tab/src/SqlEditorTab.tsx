/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { IconOrImage, s, useObjectInfoTooltip, useTranslate } from '@cloudbeaver/core-blocks';
import { createConnectionParam, useConnectionSnapshot, useConnectionTypeColor } from '@cloudbeaver/core-connections';
import { useDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { type ITabData, Tab, TabIcon, TabTitle, useTab } from '@cloudbeaver/core-ui';
import { CaptureViewContext } from '@cloudbeaver/core-view';
import { NavigationTabsService, type TabHandlerTabProps, useTabDraft } from '@cloudbeaver/plugin-navigation-tabs';
import {
  DATA_CONTEXT_SQL_EDITOR_STATE,
  ESqlDataSourceFeatures,
  getSqlEditorName,
  type ISqlEditorTabState,
  type SqlDataSourceAccess,
  useObservedSqlDataSource,
} from '@cloudbeaver/plugin-sql-editor';

import { DATA_CONTEXT_SQL_EDITOR_TAB, DATA_CONTEXT_SQL_EDITOR_TAB_DATASOURCE } from './DATA_CONTEXT_SQL_EDITOR_TAB.js';
import sqlEditorTabStyles from './SqlEditorTab.module.css';

interface ISqlEditorTabProps extends TabHandlerTabProps<ISqlEditorTabState> {
  dataSources: SqlDataSourceAccess;
}

export const SqlEditorTab = observer<ISqlEditorTabProps>(function SqlEditorTab({ tab, onSelect, onClose, dataSources }) {
  const viewContext = useContext(CaptureViewContext);
  const tabMenuContext = useDataContext(viewContext);
  const handlerState = useTabDraft(useService(NavigationTabsService), tab);
  const dataSource = useObservedSqlDataSource(handlerState.editorId, dataSources);

  const { selected } = useTab(tab.id);

  useDataContextLink(tabMenuContext, (context, id) => {
    context.set(DATA_CONTEXT_SQL_EDITOR_TAB, true, id);
    context.set(DATA_CONTEXT_SQL_EDITOR_TAB_DATASOURCE, dataSource, id);
    context.set(DATA_CONTEXT_SQL_EDITOR_STATE, handlerState, id);
  });

  const projectInfoResource = useService(ProjectInfoResource);

  const translate = useTranslate();

  const executionContext = dataSource?.executionContext;
  const project = executionContext ? projectInfoResource.get(executionContext.projectId) : undefined;
  const connectionKey = executionContext ? createConnectionParam(executionContext.projectId, executionContext.connectionId) : undefined;
  const connection = useConnectionSnapshot(connectionKey);

  const name = getSqlEditorName(handlerState, dataSource, connection);
  const icon = dataSource?.icon ?? '/icons/sql_script_m.svg';
  const saved = dataSource?.isSaved !== false;
  const isScript = dataSource?.hasFeature(ESqlDataSourceFeatures.script);
  const isReadonly = Boolean(dataSource?.isReadonly());
  const hasUnsavedMark = !saved && !isReadonly;

  function handleSelect({ tabId }: ITabData<any>) {
    return onSelect(tabId);
  }

  const handleClose = onClose ? ({ tabId }: ITabData<any>) => onClose(tabId) : undefined;

  const tooltip = useObjectInfoTooltip(connection?.name, executionContext?.defaultCatalog, executionContext?.defaultSchema, project?.name);
  const typeColor = useConnectionTypeColor(connectionKey);

  return (
    <Tab
      style={{ backgroundColor: selected ? undefined : typeColor }}
      tabId={tab.id}
      title={`${name}${tooltip ? '\n' + tooltip : ''}`}
      menuContext={tabMenuContext}
      onOpen={handleSelect}
      onClose={handleClose}
    >
      <TabIcon icon={icon} />
      <TabTitle>{name}</TabTitle>
      {isReadonly && isScript && (
        <IconOrImage title={translate('ui_readonly')} icon="/icons/lock.png" className={s(sqlEditorTabStyles, { readonlyIcon: true })} />
      )}
      {hasUnsavedMark && <div className={s(sqlEditorTabStyles, { unsavedMark: true })} />}
    </Tab>
  );
});
