/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext } from 'react';

import { type IDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';

import { DATA_CONTEXT_SQL_EDITOR_STATE } from '../DATA_CONTEXT_SQL_EDITOR_STATE.js';
import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import {
  DATA_CONTEXT_SQL_RESULT_RECORDS_REVISION,
  DATA_CONTEXT_SQL_RESULT_TAB_BINDING,
  type ISqlResultTabBinding,
} from './DATA_CONTEXT_SQL_RESULT_TAB_BINDING.js';
import { SqlResultRecordsContext } from './SqlResultRecordsContext.js';

export const SqlResultTabBindingContext = createContext<ISqlResultTabBinding | undefined>(undefined);

export function useSqlResultTabMenuContext(menuContext: IDataContext, state: ISqlEditorTabState): void {
  const binding = useContext(SqlResultTabBindingContext);
  const revision = useContext(SqlResultRecordsContext);

  useDataContextLink(menuContext, (context, id) => {
    context.set(DATA_CONTEXT_SQL_EDITOR_STATE, state, id);
    context.set(DATA_CONTEXT_SQL_RESULT_TAB_BINDING, binding ?? { state }, id);
    context.set(DATA_CONTEXT_SQL_RESULT_RECORDS_REVISION, revision, id);
  });
}
