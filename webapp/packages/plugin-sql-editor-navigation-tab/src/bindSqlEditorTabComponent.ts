/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { TabHandlerTabComponent } from '@cloudbeaver/plugin-navigation-tabs';
import type { ISqlEditorTabState, SqlDataSourceAccess } from '@cloudbeaver/plugin-sql-editor';

const SqlEditorTab = importLazyComponent(() => import('./SqlEditorTab.js').then(m => m.SqlEditorTab));

export function bindSqlEditorTabComponent(dataSources: SqlDataSourceAccess): TabHandlerTabComponent<ISqlEditorTabState> {
  return props => createElement(SqlEditorTab, { ...props, dataSources });
}
