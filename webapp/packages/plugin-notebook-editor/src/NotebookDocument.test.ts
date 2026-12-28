/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { NotebookDocument } from './NotebookDocument.js';

describe('NotebookDocument', () => {
  const sql = {
    cell_type: 'code',
    id: 'query',
    source: ['SELECT 1\n', 'FROM dual'],
    metadata: { tags: ['demo'] },
    execution_count: 7,
    outputs: [{ output_type: 'stream', name: 'stdout', text: '1' }],
  };
  const markdown = { cell_type: 'markdown', id: 'notes', source: '# Title', metadata: {}, attachments: { logo: { 'image/png': 'abc' } } };
  const input = { nbformat: 4, nbformat_minor: 5, metadata: { language_info: { name: 'sql' }, custom: { id: 3 } }, cells: [sql, markdown] };

  it('keeps multiline sources, metadata and outputs when editing another cell', () => {
    const doc = new NotebookDocument(JSON.stringify(input));
    expect(doc.cells[0]?.kind).toBe('sql');
    expect(doc.cells[0]?.source).toBe('SELECT 1\nFROM dual');
    doc.edit(1, '# Changed');
    expect(JSON.parse(doc.snapshot().text)).toEqual({ ...input, cells: [sql, { ...markdown, source: '# Changed' }] });
  });

  it('round trips a non-SQL code cell without converting it', () => {
    const other = { ...sql, metadata: { language: 'python' }, source: 'print(1)' };
    const doc = new NotebookDocument(JSON.stringify({ ...input, cells: [other] }));
    doc.edit(0, 'SELECT 2');
    expect(doc.cells[0]?.kind).toBe('other');
    expect(JSON.parse(doc.snapshot().text).cells).toEqual([other]);
  });

  it('persists cell order and unique Jupyter IDs after insertion and deletion', () => {
    const doc = NotebookDocument.create();
    doc.add('sql');
    doc.add('markdown');
    doc.add('sql');
    doc.edit(0, 'SELECT 2');
    doc.move(1, -1);
    doc.remove(2);
    const reopened = new NotebookDocument(doc.snapshot().text);
    expect(reopened.cells.map(cell => cell.kind)).toEqual(['markdown', 'sql']);
    expect(reopened.cells[1]?.source).toBe('SELECT 2');
    expect(new Set(reopened.cells.map(cell => cell.original['id'])).size).toBe(2);
  });

  it('keeps edits made while a save is in flight dirty', () => {
    const doc = new NotebookDocument(JSON.stringify(input));
    doc.edit(0, 'SELECT 2');
    const pending = doc.snapshot();
    doc.edit(0, 'SELECT 3');
    doc.markSaved(pending.revision);
    expect(doc.dirty).toBe(true);
    doc.markSaved(doc.snapshot().revision);
    expect(doc.dirty).toBe(false);
  });

  it.each([
    { ...input, nbformat: 3 },
    { ...input, cells: [{ ...sql, source: [1] }] },
    { ...input, cells: null },
  ])('rejects invalid notebook data', value => {
    expect(() => new NotebookDocument(JSON.stringify(value))).toThrow();
  });
});
