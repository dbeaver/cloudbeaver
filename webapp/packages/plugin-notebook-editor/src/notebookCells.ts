/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { schema, uuid } from '@cloudbeaver/core-utils';

export const cellSchema = schema.looseObject({
  cell_type: schema.string(),
  source: schema.union([schema.string(), schema.array(schema.string())]),
  metadata: schema.looseObject({ language: schema.unknown().optional() }).nullish(),
});

type CellKind = 'sql' | 'markdown' | 'other';
type JupyterCell = schema.infer<typeof cellSchema>;

export interface INotebookCell {
  readonly key: string;
  readonly kind: CellKind;
  readonly source: string;
  readonly original: JupyterCell;
}

export function createSqlCell(): INotebookCell {
  return readCell({
    id: uuid(),
    cell_type: 'code',
    metadata: { language: 'sql' },
    execution_count: null,
    outputs: [],
    source: '',
  });
}

export function createMarkdownCell(): INotebookCell {
  return readCell({
    id: uuid(),
    cell_type: 'markdown',
    metadata: {},
    source: '',
  });
}

function readSource(source: string | string[]): string {
  return Array.isArray(source) ? source.join('') : source;
}

function getCellKind(type: string, language: unknown): CellKind {
  if (type === 'markdown') {
    return 'markdown';
  }

  if (type === 'code' && typeof language === 'string' && language.toLowerCase() === 'sql') {
    return 'sql';
  }

  return 'other';
}

export function readCell(cell: JupyterCell, defaultLanguage?: unknown): INotebookCell {
  return {
    key: uuid(),
    kind: getCellKind(cell.cell_type, cell.metadata?.language ?? defaultLanguage),
    source: readSource(cell.source),
    original: cell,
  };
}

export function writeCell({ original, source }: INotebookCell): JupyterCell {
  if (source === readSource(original.source)) {
    return original;
  }

  return { ...original, source };
}
