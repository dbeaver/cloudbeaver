/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext, type IDataContextProvider } from '@cloudbeaver/core-data-context';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { canMutateSqlResultTabs, mutateSqlResultTabs, type SqlResultTabMutation } from './SqlResultTabMutation.js';

export interface ISqlResultTabBinding {
  readonly state: ISqlEditorTabState;
  readonly mutate?: SqlResultTabMutation;
}

export const DATA_CONTEXT_SQL_RESULT_TAB_BINDING = createDataContext<ISqlResultTabBinding>('sql-result-tab-binding');
export const DATA_CONTEXT_SQL_RESULT_RECORDS_REVISION = createDataContext<number | undefined>('sql-result-records-revision');

export function captureSqlResultTabMutation(context: IDataContextProvider, state: ISqlEditorTabState): SqlResultTabMutation {
  const binding = context.get(DATA_CONTEXT_SQL_RESULT_TAB_BINDING);

  const ownsDraft = () => !binding || binding.state === state;
  const mutate: SqlResultTabMutation = update => ownsDraft() && mutateSqlResultTabs(state, binding?.mutate, update);
  mutate.isCurrent = () => ownsDraft() && canMutateSqlResultTabs(binding?.mutate);

  return mutate;
}
