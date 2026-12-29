/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { uuid } from '@cloudbeaver/core-utils';

import type { JupyterCell } from './CELL_SCHEMA.js';

export interface INotebookCellPreset {
  readonly type: 'markdown' | 'code';
  readonly language?: string;
}

export const NOTEBOOK_CELL_PRESETS = {
  MARKDOWN: { type: 'markdown' },
  SQL: { type: 'code', language: 'sql' },
  CODE: { type: 'code' },
} as const satisfies Record<string, INotebookCellPreset>;

export function resolveCellLanguage(cell: JupyterCell, defaultLanguage?: string): string | undefined {
  if (cell.cell_type !== NOTEBOOK_CELL_PRESETS.CODE.type) {
    return undefined;
  }

  const language = cell.metadata?.language;

  return typeof language === 'string' ? language : defaultLanguage;
}

export function createCellData({ type, language }: INotebookCellPreset): JupyterCell {
  const cell: JupyterCell = {
    id: uuid(),
    cell_type: type,
    metadata: language === undefined ? {} : { language },
    source: '',
  };

  if (type === NOTEBOOK_CELL_PRESETS.CODE.type) {
    return { ...cell, execution_count: null, outputs: [] };
  }

  return cell;
}
