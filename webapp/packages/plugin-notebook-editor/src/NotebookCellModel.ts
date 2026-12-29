/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { uuid } from '@cloudbeaver/core-utils';

import type { JupyterCell } from './CELL_SCHEMA.js';
import { createCellData, NOTEBOOK_CELL_PRESETS, resolveCellLanguage } from './notebookCellPresets.js';

type CellKind = 'sql' | 'markdown' | 'other';

export interface INotebookCell {
  readonly key: string;
  readonly kind: CellKind;
  readonly source: string;
  readonly original: JupyterCell;
}

export class NotebookCellModel implements INotebookCell {
  readonly language?: string;

  constructor(
    readonly original: JupyterCell,
    defaultLanguage?: string,
    readonly source = readSource(original.source),
    readonly key: string = uuid(),
  ) {
    this.language = resolveCellLanguage(original, defaultLanguage);
  }

  get type(): string {
    return this.original.cell_type;
  }

  get isCode(): boolean {
    return this.type === NOTEBOOK_CELL_PRESETS.CODE.type;
  }

  get isSql(): boolean {
    return this.language?.toLowerCase() === NOTEBOOK_CELL_PRESETS.SQL.language;
  }

  get isMarkdown(): boolean {
    return this.type === NOTEBOOK_CELL_PRESETS.MARKDOWN.type;
  }

  get kind(): CellKind {
    if (this.isMarkdown) {
      return 'markdown';
    }

    return this.isSql ? 'sql' : 'other';
  }

  static createSql(): NotebookCellModel {
    return NotebookCellModel.fromJupyter(createCellData(NOTEBOOK_CELL_PRESETS.SQL));
  }

  static createCode(language?: string): NotebookCellModel {
    return NotebookCellModel.fromJupyter(createCellData({ ...NOTEBOOK_CELL_PRESETS.CODE, language }));
  }

  static createMarkdown(): NotebookCellModel {
    return NotebookCellModel.fromJupyter(createCellData(NOTEBOOK_CELL_PRESETS.MARKDOWN));
  }

  static fromJupyter(cell: JupyterCell, defaultLanguage?: string): NotebookCellModel {
    return new NotebookCellModel(cell, defaultLanguage);
  }

  withSource(source: string): NotebookCellModel {
    return new NotebookCellModel(this.original, this.language, source, this.key);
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
