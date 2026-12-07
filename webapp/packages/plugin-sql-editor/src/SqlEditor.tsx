/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { SqlDataSourceAccess } from './SqlDataSource/SqlDataSourceContext.js';
import { SqlDataSourceScope } from './SqlDataSource/SqlDataSourceScope.js';
import { LegacySqlEditorServiceScope } from './SqlEditor/LegacySqlEditorServiceScope.js';
import { type SqlEditorServiceAccess, SqlEditorServiceContext } from './SqlEditor/SqlEditorServiceContext.js';
import { type ISqlEditorLayoutProps, SqlEditorLayout } from './SqlEditorLayout.js';
import { LegacySqlQueryServiceScope } from './SqlResultTabs/LegacySqlQueryServiceScope.js';
import { SqlQueryServiceContext } from './SqlResultTabs/SqlQueryServiceContext.js';

export type SqlEditorProps = ISqlEditorLayoutProps & { dataSources?: SqlDataSourceAccess; editorService?: SqlEditorServiceAccess };

export function SqlEditor({ dataSources, editorService, ...props }: SqlEditorProps): React.JSX.Element {
  const queryService = useContext(SqlQueryServiceContext);
  const layout = <SqlEditorLayout {...props} />;
  const editor = queryService ? layout : <LegacySqlQueryServiceScope>{layout}</LegacySqlQueryServiceScope>;

  return (
    <SqlDataSourceScope owner={dataSources}>
      {editorService ? (
        <SqlEditorServiceContext value={editorService}>{editor}</SqlEditorServiceContext>
      ) : (
        <LegacySqlEditorServiceScope>{editor}</LegacySqlEditorServiceScope>
      )}
    </SqlDataSourceScope>
  );
}
