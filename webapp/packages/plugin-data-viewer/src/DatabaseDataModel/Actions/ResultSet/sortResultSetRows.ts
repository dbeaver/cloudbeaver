/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isResultSetComplexValue, isResultSetContentValue } from '@dbeaver/result-set-api';

import { EOrder } from '../../Order.js';
import type { IGridRowKey } from '../Grid/IGridDataKey.js';
import { isResultSetGeometryValue } from './isResultSetGeometryValue.js';
import type { IResultSetValue } from './ResultSetFormatAction.js';

interface IColumnOrder {
  index: number;
  order: EOrder;
  dataKind?: string | null;
}

interface IDecimal {
  sign: number;
  exponent: number;
  digits: string;
}

interface ITimestamp {
  milliseconds: number;
  remainder: string;
}

type SortValue = string | number | IDecimal | ITimestamp | null;

const collator = new Intl.Collator();

export function sortResultSetRows(
  rows: readonly IGridRowKey[],
  orders: readonly IColumnOrder[],
  getRow: (key: IGridRowKey) => IResultSetValue[],
): IGridRowKey[] {
  const columns = orders.map(({ index, order, dataKind }) => ({
    index,
    direction: order === EOrder.asc ? 1 : -1,
    kind: dataKind?.toUpperCase(),
  }));

  // Read the edited values once per row, outside the comparison loop.
  const entries = rows.map(key => {
    const row = getRow(key);
    return { key, values: columns.map(({ index, kind }) => getSortValue(row[index], kind)) };
  });

  entries.sort((left, right) => {
    for (let i = 0; i < columns.length; i++) {
      const a = left.values[i] ?? null;
      const b = right.values[i] ?? null;

      if (a === b) {
        continue;
      }

      if (a === null || b === null) {
        return a === null ? 1 : -1;
      }

      const comparison = compareValues(a, b);

      if (comparison !== 0) {
        return comparison * columns[i]!.direction;
      }
    }

    return 0;
  });

  return entries.map(entry => entry.key);
}

function getSortValue(cell: IResultSetValue | undefined, kind: string | undefined): SortValue {
  let value: unknown = cell;

  if (isResultSetContentValue(cell)) {
    value = cell.text ?? cell.binary;
  } else if (isResultSetGeometryValue(cell)) {
    value = cell.text;
  } else if (isResultSetComplexValue(cell)) {
    value = cell.value;
  }

  if (value === null || value === undefined) {
    return null;
  }

  if (kind === 'NUMERIC') {
    return parseDecimal(String(value));
  }

  if (kind === 'DATE' || kind === 'DATETIME') {
    if (typeof value === 'number' && !Number.isNaN(value)) {
      return { milliseconds: value, remainder: '' };
    }

    return parseTimestamp(String(value));
  }

  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value;
  }

  if (typeof value === 'boolean') {
    return Number(value);
  }

  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);

  return kind === 'BOOLEAN' ? Number(text === '1' || text.toLowerCase() === 'true') : text;
}

function parseTimestamp(text: string): ITimestamp | string {
  // Let Date.parse handle the time zone, keeping digits beyond milliseconds for ties.
  const fraction = /(\d{2}:\d{2}:\d{2}\.\d{3})(\d+)/;
  const match = fraction.exec(text);
  const milliseconds = Date.parse(match ? text.replace(fraction, '$1') : text);

  if (Number.isNaN(milliseconds)) {
    return text;
  }

  return { milliseconds, remainder: match?.[2]?.replace(/0+$/, '') ?? '' };
}

// NUMERIC values can exceed JavaScript's precision. Compare the significant digits at equal exponents.
function parseDecimal(text: string): IDecimal | string {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());

  if (!match || (!match[2] && !match[3])) {
    return text;
  }

  const [, sign, whole = '', fraction = '', exponent = '0'] = match;
  const raw = whole + fraction;
  const start = raw.search(/[1-9]/);

  if (start < 0) {
    return { sign: 0, exponent: 0, digits: '' };
  }

  return {
    sign: sign === '-' ? -1 : 1,
    exponent: whole.length - start + Number(exponent),
    digits: raw.slice(start).replace(/0+$/, ''),
  };
}

function compareValues(a: Exclude<SortValue, null>, b: Exclude<SortValue, null>): number {
  if (typeof a === 'string') {
    return typeof b === 'string' ? collator.compare(a, b) : 1;
  }

  if (typeof b === 'string') {
    return -1;
  }

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  if (typeof a === 'object' && typeof b === 'object') {
    if ('milliseconds' in a && 'milliseconds' in b) {
      return a.milliseconds - b.milliseconds || compareDigits(a.remainder, b.remainder);
    }

    if (!('sign' in a && 'sign' in b)) {
      return 0;
    }

    if (a.sign !== b.sign) {
      return a.sign - b.sign;
    }

    if (a.exponent !== b.exponent) {
      return (a.exponent - b.exponent) * a.sign;
    }

    return compareDigits(a.digits, b.digits) * a.sign;
  }

  return 0;
}

function compareDigits(a: string, b: string): number {
  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
}
