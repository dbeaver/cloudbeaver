/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { schema } from '@cloudbeaver/core-utils';

import { CELL_SCHEMA } from './CELL_SCHEMA.js';
import { type INotebookCell, NotebookCellModel } from './NotebookCellModel.js';
import { NOTEBOOK_CELL_PRESETS } from './notebookCellPresets.js';

const NOTEBOOK_SCHEMA = schema.looseObject({
  nbformat: schema.literal(4),
  cells: schema.array(CELL_SCHEMA),
  metadata: schema.looseObject({
    language_info: schema.looseObject({ name: schema.unknown().optional() }).nullish(),
    kernelspec: schema.looseObject({ language: schema.unknown().optional() }).nullish(),
  }),
});

const DEFAULT_NOTEBOOK_DOCUMENT_DATA = {
  nbformat: 4,
  nbformat_minor: 5,
  metadata: { language_info: { name: NOTEBOOK_CELL_PRESETS.SQL.language } },
  cells: [],
} satisfies schema.infer<typeof NOTEBOOK_SCHEMA>;

export class NotebookDocument {
  readonly cells: NotebookCellModel[];
  readonly defaultLanguage?: string;
  saving = false;

  private readonly original: schema.infer<typeof NOTEBOOK_SCHEMA>;
  private revision = 0;
  private savedRevision = 0;

  constructor(text: string) {
    const data = NOTEBOOK_SCHEMA.parse(JSON.parse(text));
    const language = data.metadata.language_info?.name;
    const kernelLanguage = data.metadata.kernelspec?.language;

    this.original = data;

    if (typeof language === 'string') {
      this.defaultLanguage = language;
    } else if (typeof kernelLanguage === 'string') {
      this.defaultLanguage = kernelLanguage;
    }

    this.cells = data.cells.map(cell => NotebookCellModel.fromJupyter(cell, this.defaultLanguage));

    makeObservable<this, 'revision' | 'savedRevision'>(this, {
      cells: observable.shallow,
      saving: observable.ref,
      revision: observable.ref,
      savedRevision: observable.ref,
      dirty: computed,
      add: action,
      edit: action,
      move: action,
      remove: action,
      markSaved: action,
    });
  }

  static create(): NotebookDocument {
    return new NotebookDocument(JSON.stringify(DEFAULT_NOTEBOOK_DOCUMENT_DATA));
  }

  get dirty(): boolean {
    return this.savedRevision !== this.revision;
  }

  get isSqlNotebook(): boolean {
    return this.defaultLanguage?.toLowerCase() === NOTEBOOK_CELL_PRESETS.SQL.language;
  }

  add(cell: INotebookCell, index = this.cells.length): void {
    const model = new NotebookCellModel(cell.original, this.defaultLanguage, cell.source, cell.key);

    this.cells.splice(index, 0, model);
    this.revision++;
  }

  edit(index: number, source: string): void {
    const cell = this.cells[index];

    if (cell && (cell.isMarkdown || cell.isCode) && cell.source !== source) {
      this.cells[index] = cell.withSource(source);
      this.revision++;
    }
  }

  move(index: number, target: number): void {
    const cell = this.cells[index];

    if (cell && index !== target && this.cells[target]) {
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
    const cells = this.cells.map(cell => cell.toJupyter());

    return { text: JSON.stringify({ ...this.original, cells }, null, 2), revision: this.revision };
  }

  markSaved(revision: number): void {
    this.savedRevision = revision;
  }
}
