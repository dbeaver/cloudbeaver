/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { SqlDataSourceService, SqlEditorService } from '@cloudbeaver/plugin-sql-editor';

import { type ISqlEditorScreenContentProps, SqlEditorScreenContent } from './SqlEditorScreenContent.js';

type LegacySqlEditorScreenProps = Omit<ISqlEditorScreenContentProps, 'dataSources' | 'editorService'> &
  Partial<Pick<ISqlEditorScreenContentProps, 'dataSources' | 'editorService'>>;

export function LegacySqlEditorScreen({ dataSources, editorService, ...props }: LegacySqlEditorScreenProps): React.JSX.Element {
  const sqlDataSourceService = useService(SqlDataSourceService);
  const sqlEditorService = useService(SqlEditorService);

  return createElement(SqlEditorScreenContent, {
    ...props,
    dataSources: dataSources ?? sqlDataSourceService,
    editorService: editorService ?? sqlEditorService,
  });
}
