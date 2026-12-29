/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import { createMenu } from '@cloudbeaver/core-view';

import type { NotebookDocument } from './NotebookDocument.js';
import type { NotebookSource } from './NotebookEditorService.js';

export interface INotebookContext {
  document: NotebookDocument;
  source: NotebookSource;
}

export const MENU_NOTEBOOK_FOOTER = createMenu('notebook-footer', { label: 'Notebook footer menu' });
export const DATA_CONTEXT_NOTEBOOK = createDataContext<INotebookContext>('notebook-editor');
