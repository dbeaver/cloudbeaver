/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { SqlEditorModelAccess } from '../SqlEditorModel/SqlEditorModelService.js';

export interface ISqlEditorProps {
  state: ISqlEditorTabState;
  models: SqlEditorModelAccess;
  className?: string;
}
