/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { schema, uuid } from '@cloudbeaver/core-utils';

const cellSchema = schema.looseObject({
  cell_type: schema.string(),
  source: schema.union([schema.string(), schema.array(schema.string())]),
  metadata: schema.looseObject({ language: schema.unknown().optional() }).nullish(),
});

const notebookSchema = schema.looseObject({
  nbformat: schema.literal(4),
  cells: schema.array(cellSchema),
  metadata: schema.looseObject({
    language_info: schema.looseObject({ name: schema.unknown().optional() }).nullish(),
    kernelspec: schema.looseObject({ language: schema.unknown().optional() }).nullish(),
  }),
});

type CellKind = 'sql' | 'markdown' | 'other';
type JupyterCell = schema.infer<typeof cellSchema>;

export interface INotebookCell {
  readonly key: string;
  readonly kind: CellKind;
  readonly source: string;
  readonly original: JupyterCell;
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

function readCell(cell: JupyterCell, defaultLanguage: unknown): INotebookCell {
  return {
    key: uuid(),
    kind: getCellKind(cell.cell_type, cell.metadata?.language ?? defaultLanguage),
    source: readSource(cell.source),
    original: cell,
  };
}

export class NotebookDocument {
  readonly cells: INotebookCell[];

  private readonly original: schema.infer<typeof notebookSchema>;
  private revision = 0;
  private savedRevision = 0;

  constructor(text: string) {
    const data = notebookSchema.parse(JSON.parse(text));
    const language = data.metadata.language_info?.name ?? data.metadata.kernelspec?.language;

    this.original = data;
    this.cells = data.cells.map(cell => readCell(cell, language));

    makeObservable<this, 'revision' | 'savedRevision'>(this, {
      cells: observable.shallow,
      revision: observable,
      savedRevision: observable,
      dirty: computed,
      add: action,
      edit: action,
      move: action,
      remove: action,
      markSaved: action,
    });
  }

  static create(): NotebookDocument {
    return new NotebookDocument(JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: { language_info: { name: 'sql' } }, cells: [] }));
  }

  get dirty(): boolean {
    return this.savedRevision !== this.revision;
  }

  add(kind: 'sql' | 'markdown'): void {
    const cell =
      kind === 'sql'
        ? { cell_type: 'code', metadata: { language: 'sql' }, execution_count: null, outputs: [] }
        : { cell_type: 'markdown', metadata: {} };

    this.cells.push(readCell({ ...cell, id: uuid(), source: '' }, 'sql'));
    this.revision++;
  }

  edit(index: number, source: string): void {
    const cell = this.cells[index];

    if (cell && cell.kind !== 'other' && cell.source !== source) {
      this.cells[index] = { ...cell, source };
      this.revision++;
    }
  }

  move(index: number, offset: -1 | 1): void {
    const target = index + offset;
    const cell = this.cells[index];

    if (cell && this.cells[target]) {
      this.cells.splice(index, 1);
      this.cells.splice(target, 0, cell);
      this.revision++;
    }
  }

  remove(index: number): void {
    if (this.cells[index]) {
      this.cells.splice(index, 1);
      this.revision++;
    }
  }

  snapshot(): { text: string; revision: number } {
    const cells = this.cells.map(({ original, source }) => {
      const originalSource = readSource(original.source);

      if (source === originalSource) {
        return original;
      }

      return { ...original, source };
    });

    return { text: JSON.stringify({ ...this.original, cells }, null, 2), revision: this.revision };
  }

  markSaved(revision: number): void {
    this.savedRevision = revision;
  }
}
