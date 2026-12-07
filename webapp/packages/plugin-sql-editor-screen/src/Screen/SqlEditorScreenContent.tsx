/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';

import { Loader, TextPlaceholder, useAutoLoad, useObservableRef, useTranslate } from '@cloudbeaver/core-blocks';
import { ConnectionExecutionContexts, ConnectionExecutionContextService, type IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { uuid } from '@cloudbeaver/core-utils';
import {
  type ISqlEditorTabState,
  MemorySqlDataSource,
  SqlEditor,
  type SqlDataSourceAccess,
  type SqlEditorModelAccess,
  type SqlEditorServiceAccess,
  useObservedSqlDataSource,
} from '@cloudbeaver/plugin-sql-editor';

import type { ISqlEditorScreenParams } from './ISqlEditorScreenParams.js';

export interface ISqlEditorScreenContentProps extends ISqlEditorScreenParams {
  models?: SqlEditorModelAccess;
  dataSources: SqlDataSourceAccess;
  editorService: SqlEditorServiceAccess;
}

export const SqlEditorScreenContent = observer<ISqlEditorScreenContentProps>(function SqlEditorScreenContent({
  contextId,
  models,
  dataSources,
  editorService,
}) {
  const translate = useTranslate();
  const connectionExecutionContexts = useService(ConnectionExecutionContexts);
  const contextLoader = connectionExecutionContexts.loader(() => ({ contextId }));
  useAutoLoad(SqlEditorScreenContent, contextLoader);
  const connectionExecutionContextService = useService(ConnectionExecutionContextService);
  const context = connectionExecutionContextService.get(contextId);

  const state = useObservableRef(
    () => ({
      state: null as null | ISqlEditorTabState,
      setState(contextInfo: IConnectionExecutionContextInfo | undefined) {
        if (contextInfo) {
          const editorId = uuid();

          this.state = this.editorService.getState(editorId, MemorySqlDataSource.key, 0, undefined);

          this.dataSources.create(this.state, MemorySqlDataSource.key, { script: '', executionContext: contextInfo });
        } else {
          this.state = null;
        }
      },
    }),
    { state: observable, dataSources: observable.ref, editorService: observable.ref },
    { dataSources, editorService },
  );

  const dataSource = useObservedSqlDataSource(state.state?.editorId, dataSources);

  if (context?.context?.id !== dataSource?.executionContext?.id) {
    state.setState(context?.context);
  }

  return (
    <Loader state={[contextLoader]}>
      {state.state ? (
        <SqlEditor state={state.state} models={models} dataSources={dataSources} editorService={editorService} />
      ) : (
        <TextPlaceholder>{translate('sql_editor_screen_context_not_found')}</TextPlaceholder>
      )}
    </Loader>
  );
});
