/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Loader, s, TextPlaceholder, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type IDatabaseDataModel, TableViewerStorageService, useDatabaseCanCancel } from '@cloudbeaver/plugin-data-viewer';

import type { IStatisticsTab } from '../ISqlEditorTabState.js';
import type { QueryDataSource } from '../QueryDataSource.js';
import classes from './SqlScriptStatisticsPanel.module.css';
import { useSqlStatistics } from './useSqlStatistics.js';

interface IProps {
  tab: IStatisticsTab;
}

export const SqlScriptStatisticsPanel = observer<IProps>(function SqlScriptStatisticsPanel({ tab }) {
  const tableViewerStorageService = useService(TableViewerStorageService);
  const statistics = useSqlStatistics(tab.tabId);
  const translate = useTranslate();
  const styles = useS(classes);
  const source = statistics?.modelId ? tableViewerStorageService.get<IDatabaseDataModel<QueryDataSource>>(statistics.modelId)?.source : undefined;
  const canCancel = useDatabaseCanCancel(source);

  if (!statistics) {
    return <TextPlaceholder>{translate('sql_editor_sql_statistics_unavailable')}</TextPlaceholder>;
  }

  return (
    <div className={s(styles, { statistics: true })}>
      {translate('sql_editor_sql_execution_executed_queries')} {statistics.executedQueries} / {statistics.queries}
      <br />
      {translate('data_viewer_statistics_duration')} {statistics.executeTime} {translate('ui_ms')}
      <br />
      {translate('data_viewer_statistics_updated_rows')} {statistics.updatedRows}
      <br />
      {source && (
        <>
          <Loader message="sql_editor_sql_execution_executing" cancelDisabled={!canCancel} inline onCancel={() => source.cancel()} />
          <pre className={s(styles, { query: true })}>{source.options?.query}</pre>
        </>
      )}
    </div>
  );
});
