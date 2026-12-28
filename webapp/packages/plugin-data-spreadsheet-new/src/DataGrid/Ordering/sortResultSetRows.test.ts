/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { EOrder, type IGridRowKey, type IResultSetValue } from '@cloudbeaver/plugin-data-viewer';

import { sortResultSetRows } from './sortResultSetRows.js';

function sortColumn(values: IResultSetValue[], dataKind: string, order = EOrder.asc) {
  const rows = values.map((_, index) => ({ index, subIndex: 0 }));
  const sorted = sortResultSetRows(rows, [{ index: 0, dataKind, order }], key => [values[key.index]!]);

  return sorted.map(key => key.index);
}

describe('sortResultSetRows', () => {
  test('merges newly loaded values into the order of the entire result', () => {
    const values = ['10', '2', '30'];

    expect(sortColumn(values, 'NUMERIC')).toEqual([1, 0, 2]);

    values.push('1', '20');
    expect(sortColumn(values, 'NUMERIC')).toEqual([3, 1, 0, 4, 2]);
    expect(sortColumn(values, 'NUMERIC', EOrder.desc)).toEqual([2, 4, 0, 1, 3]);
  });

  test('keeps the source keys and the original order of ties, including inserted rows', () => {
    const original = { index: 0, subIndex: 0 };
    const added = { index: 0, subIndex: 1 };
    const other = { index: 1, subIndex: 0 };
    const last = { index: 2, subIndex: 0 };
    const rows = Object.freeze([original, added, other, last]);
    const data = new Map<IGridRowKey, IResultSetValue[]>([
      [original, [1, 'b']],
      [added, [2, 'a']],
      [other, [2, 'a']],
      [last, [3, 'b']],
    ]);

    const sorted = sortResultSetRows(
      rows,
      [
        { index: 1, order: EOrder.asc },
        { index: 0, order: EOrder.desc },
      ],
      key => data.get(key)!,
    );

    expect(sorted).toEqual([added, other, last, original]);
    expect(sorted[0]).toBe(added);
    expect(rows).toEqual([original, added, other, last]);
  });

  test('sorts large integers exactly and puts nulls last in both directions', () => {
    const values = [null, '9007199254740993', '9007199254740992', '-1.5', 2];

    expect(sortColumn(values, 'numeric')).toEqual([3, 4, 2, 1, 0]);
    expect(sortColumn(values, 'numeric', EOrder.desc)).toEqual([1, 2, 4, 3, 0]);
  });

  test('does not lose precision when ordering decimal strings', () => {
    const values = ['1.0000000000000002', '1.00000000000000001', '1', '-1.00000000000000001', '-1.00000000000000002', '1e-18'];

    expect(sortColumn(values, 'NUMERIC')).toEqual([4, 3, 5, 2, 1, 0]);
  });

  test('preserves ties across decimal notation, signed zero and exponents', () => {
    const values = ['-1.20', '0', '-12e-1', '-1.20000000000000001', '+.002', '-0.0', '2e-3'];

    expect(sortColumn(values, 'NUMERIC')).toEqual([3, 0, 2, 1, 5, 4, 6]);
    expect(sortColumn(values, 'NUMERIC', EOrder.desc)).toEqual([4, 6, 1, 5, 0, 2, 3]);
  });

  test('orders timestamps within the same millisecond in both directions', () => {
    const values = ['2026-12-28 10:00:00.000002', '2026-12-28 10:00:00.000001', '2026-12-28 10:00:00.000001001', '2026-12-28 10:00:00'];

    expect(sortColumn(values, 'DATETIME')).toEqual([3, 1, 2, 0]);
    expect(sortColumn(values, 'DATETIME', EOrder.desc)).toEqual([0, 2, 1, 3]);
  });

  test('compares instants across offsets and preserves ties with different fractional widths', () => {
    const values = [
      '2026-12-28T11:00:00.123010+01:00',
      '2026-12-28T10:00:00.12301Z',
      '2026-12-28T10:00:00.123009999Z',
      '2026-12-28T09:59:59.999999Z',
    ];

    expect(sortColumn(values, 'DATETIME')).toEqual([3, 2, 0, 1]);
    expect(sortColumn(values, 'DATETIME', EOrder.desc)).toEqual([0, 1, 2, 3]);
  });

  test('orders nanoseconds across the Unix epoch alongside millisecond values', () => {
    const values = [0, '1969-12-31T23:59:59.999999999Z', -1, '1970-01-01T00:00:00.000000001Z', '1970-01-01T00:00:00Z'];

    expect(sortColumn(values, 'DATETIME')).toEqual([2, 1, 0, 4, 3]);
  });

  test('compares local dates and times independently of browser time zone and daylight saving gaps', () => {
    expect(sortColumn(['2026-03-08 03:00:00', '2026-03-08 02:30:00', '2026-03-08 01:59:59'], 'DATETIME')).toEqual([2, 1, 0]);
    expect(sortColumn(['2026-03-01', '2026-02-28', '2024-02-29'], 'DATE')).toEqual([2, 1, 0]);
    expect(sortColumn(['09:00:00.01', '09:00:00.01000', '09:00:00.009999999'], 'TIME', EOrder.desc)).toEqual([0, 1, 2]);
  });

  test('recognizes DBeaver time and timestamp offsets separated by a space', () => {
    expect(sortColumn(['10:30:00 +0000', '12:00:00 +0200', '11:00:00 +0100'], 'DATETIME')).toEqual([1, 2, 0]);
    expect(sortColumn(['2026-12-28 11:00:00.000001 +0100', '2026-12-28T10:00:00Z', '2026-12-28 05:00:00.000001 -0500'], 'DATETIME')).toEqual([
      1, 0, 2,
    ]);
  });

  test('keeps unsupported values sortable as text without treating them as numbers, dates or nulls', () => {
    expect(sortColumn(['unknown', '10', '2', 'NaN', null], 'NUMERIC')).toEqual([2, 1, 3, 0, 4]);
    expect(sortColumn(['unknown', '2026-02-29', '2026-03-01', null], 'DATE')).toEqual([2, 1, 0, 3]);
  });

  test('uses typed values and loaded content text', () => {
    expect(sortColumn(['2026-02-01T10:00:00Z', '2026-02-01T11:00:00+02:00'], 'DATETIME')).toEqual([1, 0]);
    expect(sortColumn([true, 'false', '1', false], 'BOOLEAN')).toEqual([1, 3, 0, 2]);
    expect(sortColumn([{ $type: 'content', text: 'z' }, 'a', 'null', null], 'STRING')).toEqual([1, 2, 0, 3]);
    expect(sortColumn([], 'NUMERIC')).toEqual([]);
  });
});
