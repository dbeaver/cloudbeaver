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

type SortValue = string | number | IDecimal | null;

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

  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value;
  }

  if (typeof value === 'boolean') {
    return Number(value);
  }

  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);

  switch (kind) {
    case 'BOOLEAN':
      return Number(text === '1' || text.toLowerCase() === 'true');
    case 'DATE':
    case 'DATETIME': {
      const time = Date.parse(text);
      return Number.isNaN(time) ? text : time;
    }
    default:
      return text;
  }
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
    if (a.sign !== b.sign) {
      return a.sign - b.sign;
    }

    if (a.exponent !== b.exponent) {
      return (a.exponent - b.exponent) * a.sign;
    }

    if (a.digits === b.digits) {
      return 0;
    }

    return a.digits < b.digits ? -a.sign : a.sign;
  }

  return 0;
}
