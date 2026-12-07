/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { ISqlEditorModel } from './ISqlEditorModel.js';
import type { SqlEditorModelAccess } from './SqlEditorModelService.js';

export function useSqlEditorModel(state: ISqlEditorTabState, models: SqlEditorModelAccess): ISqlEditorModel {
  const { editorId } = state;
  const subscribe = useCallback((listener: () => void) => models.subscribeModelRetirement(editorId, listener), [editorId, models]);

  const getSnapshot = useCallback(() => models.getModel(editorId), [editorId, models]);

  const model = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return model ?? models.getOrCreate(state);
}
