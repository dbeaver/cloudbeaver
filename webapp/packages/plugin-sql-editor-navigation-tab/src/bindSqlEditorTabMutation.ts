/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ITab, NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import type { ISqlEditorTabState, SqlResultTabMutation } from '@cloudbeaver/plugin-sql-editor';

export function bindSqlEditorTabMutation(
  tabs: NavigationTabsService,
  tab: ITab<ISqlEditorTabState>,
  state: ISqlEditorTabState,
): SqlResultTabMutation {
  const isCurrent = () => tabs.ownsTab(tab) && tab.handlerState === state;
  const mutate: SqlResultTabMutation = update => isCurrent() && tabs.mutateTab(tab, () => update(state));
  mutate.isCurrent = isCurrent;
  mutate.subscribeSelection = tabs.subscribeTabRecords;

  if (tabs.usesExplicitPersistence) {
    mutate.observeRecords = {
      subscribe: tabs.subscribeTabRecords,
      getSnapshot: () => (isCurrent() ? tabs.getTabRecordRevision(tab) : undefined),
    };
  }

  return mutate;
}
