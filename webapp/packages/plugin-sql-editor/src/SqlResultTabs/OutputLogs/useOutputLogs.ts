/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useSyncExternalStore } from 'react';

import type { ISqlEditorTabState } from '../../ISqlEditorTabState.js';
import { useScopedSqlDataSource } from '../../SqlDataSource/useSqlDataSource.js';
import { useScopedSqlExecutionContext } from '../../SqlDataSource/useSqlExecutionContext.js';
import { OutputLogsHistory } from './OutputLogsHistory.js';
import { OutputLogsService } from './OutputLogsService.js';
import { EMPTY_OUTPUT_LOGS, type IOutputLog } from './SessionOutputLogs.js';

const emptySnapshot = () => EMPTY_OUTPUT_LOGS;
const emptySubscription = () => () => {};

export function useOutputLogs(editorState: ISqlEditorTabState): readonly IOutputLog[] {
  const session = useEffectSession();
  const history = useService(OutputLogsHistory).forSession(session);
  const outputLogsService = useService(OutputLogsService);
  const dataSource = useScopedSqlDataSource(editorState.editorId);
  const context = useScopedSqlExecutionContext(dataSource);
  const events = useSyncExternalStore(history?.subscribe ?? emptySubscription, history?.getSnapshot ?? emptySnapshot);

  return outputLogsService.filterOutputLogsByContext(events, context, session);
}
