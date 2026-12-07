/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { LegacySqlEditorScreen } from './LegacySqlEditorScreen.js';
import { type ISqlEditorScreenContentProps, SqlEditorScreenContent } from './SqlEditorScreenContent.js';

type SqlEditorScreenProps = Omit<ISqlEditorScreenContentProps, 'dataSources' | 'editorService'> &
  Partial<Pick<ISqlEditorScreenContentProps, 'dataSources' | 'editorService'>>;

export function SqlEditorScreen({ dataSources, editorService, ...props }: SqlEditorScreenProps): React.JSX.Element {
  return dataSources && editorService ? (
    <SqlEditorScreenContent {...props} dataSources={dataSources} editorService={editorService} />
  ) : (
    <LegacySqlEditorScreen {...props} dataSources={dataSources} editorService={editorService} />
  );
}
