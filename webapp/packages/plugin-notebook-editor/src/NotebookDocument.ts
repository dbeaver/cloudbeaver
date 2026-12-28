/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { uuid } from '@cloudbeaver/core-utils';

type CellKind = 'sql' | 'markdown' | 'other';
type JsonObject = Record<string, unknown>;

export interface INotebookCell {
  readonly key: string;
  readonly kind: CellKind;
  readonly source: string;
  readonly original: JsonObject;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readCell(cell: unknown, language: unknown): INotebookCell {
  if (!isObject(cell) || typeof cell['cell_type'] !== 'string') {
    throw new Error('Invalid notebook cell');
  }

  const source = cell['source'];
  const metadata = cell['metadata'];
  const cellLanguage = isObject(metadata) && metadata['language'] != null ? metadata['language'] : language;

  if (typeof source !== 'string' && !(Array.isArray(source) && source.every(line => typeof line === 'string'))) {
    throw new Error('Invalid notebook cell source');
  }

  let kind: CellKind = 'other';

  if (cell['cell_type'] === 'markdown') {
    kind = 'markdown';
  } else if (cell['cell_type'] === 'code' && typeof cellLanguage === 'string' && cellLanguage.toLowerCase() === 'sql') {
    kind = 'sql';
  }

  return { key: uuid(), kind, source: typeof source === 'string' ? source : source.join(''), original: cell };
}

export class NotebookDocument {
  readonly cells: INotebookCell[];
  private readonly original: JsonObject;
  private revision = 0;
  private savedRevision = 0;

  constructor(text: string) {
    const data: unknown = JSON.parse(text);

    if (!isObject(data) || data['nbformat'] !== 4 || !Array.isArray(data['cells']) || !isObject(data['metadata'])) {
      throw new Error('Expected a Jupyter v4 notebook');
    }

    const info = data['metadata']['language_info'];
    const kernel = data['metadata']['kernelspec'];
    const language = (isObject(info) ? info['name'] : undefined) ?? (isObject(kernel) ? kernel['language'] : undefined);
    this.original = data;
    this.cells = data['cells'].map(cell => readCell(cell, language));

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
    // Keep unedited sources, outputs, attachments and vendor-specific fields intact.
    const cells = this.cells.map(({ original, source }) => {
      const previous = original['source'];
      return source === (Array.isArray(previous) ? previous.join('') : previous) ? original : { ...original, source };
    });

    return { text: JSON.stringify({ ...this.original, cells }, null, 2), revision: this.revision };
  }

  markSaved(revision: number): void {
    this.savedRevision = revision;
  }
}
