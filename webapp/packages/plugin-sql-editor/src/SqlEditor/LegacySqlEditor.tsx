/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';

import { SqlEditorModelService } from '../SqlEditorModel/SqlEditorModelService.js';
import type { ISqlEditorProps } from './ISqlEditorProps.js';
import { SqlEditor } from './SqlEditor.js';

export function LegacySqlEditor(props: Omit<ISqlEditorProps, 'models'>): React.JSX.Element {
  const sqlEditorModelService = useService(SqlEditorModelService);

  return <SqlEditor {...props} models={sqlEditorModelService} />;
}
