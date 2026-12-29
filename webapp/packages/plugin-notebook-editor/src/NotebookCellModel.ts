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

export class NotebookCellModel implements INotebookCell {
  constructor(
    readonly original: JupyterCell,
    readonly kind: CellKind,
    readonly source = readSource(original.source),
    readonly key: string = uuid(),
  ) {}

  static createSql(): NotebookCellModel {
    return NotebookCellModel.fromJupyter({
      id: uuid(),
      cell_type: 'code',
      metadata: { language: 'sql' },
      execution_count: null,
      outputs: [],
      source: '',
    });
  }

  static createMarkdown(): NotebookCellModel {
    return NotebookCellModel.fromJupyter({
      id: uuid(),
      cell_type: 'markdown',
      metadata: {},
      source: '',
    });
  }

  static fromJupyter(cell: JupyterCell, defaultLanguage?: unknown): NotebookCellModel {
    const language = cell.metadata?.language ?? defaultLanguage;

    return new NotebookCellModel(cell, getCellKind(cell.cell_type, language));
  }

  withSource(source: string): NotebookCellModel {
    return new NotebookCellModel(this.original, this.kind, source, this.key);
  }

  toJupyter(): JupyterCell {
    if (this.source === readSource(this.original.source)) {
      return this.original;
    }

    return { ...this.original, source: this.source };
  }
}

export const createSqlCell = NotebookCellModel.createSql;
export const createMarkdownCell = NotebookCellModel.createMarkdown;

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
