/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Temporal } from '@js-temporal/polyfill';
import { Decimal } from 'decimal.js';

import { EOrder, type IGridRowKey, type IResultSetValue, isResultSetGeometryValue } from '@cloudbeaver/plugin-data-viewer';
import { DatabaseDataType } from '@dbeaver/database-commons';
import { isResultSetComplexValue, isResultSetContentValue, ResultSetApi } from '@dbeaver/result-set-api';

interface IColumnOrder {
  index: number;
  order: EOrder;
  dataKind?: string | null;
}

type SortValue = string | number | bigint | Decimal | null;

const collator = new Intl.Collator();

export function sortResultSetRows(
  rows: readonly IGridRowKey[],
  orders: readonly IColumnOrder[],
  getRow: (key: IGridRowKey) => IResultSetValue[],
): IGridRowKey[] {
  const columns = orders.map(column => ({
    index: column.index,
    direction: column.order === EOrder.asc ? 1 : -1,
    type: ResultSetApi.getColumnDataType(column),
  }));

  // Read the edited values once per row, outside the comparison loop.
  const entries = rows.map(key => {
    const row = getRow(key);
    return { key, values: columns.map(({ index, type }) => getSortValue(row[index], type)) };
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

function getSortValue(cell: IResultSetValue | undefined, type: DatabaseDataType): SortValue {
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

  try {
    switch (type) {
      case DatabaseDataType.Number: {
        const text = String(value).trim();
        const decimal = new Decimal(text);

        return decimal.isNaN() ? text : decimal;
      }
      case DatabaseDataType.Date:
      case DatabaseDataType.Time:
      case DatabaseDataType.DateTime:
        return getTimestamp(value);
    }
  } catch {
    // Keep unrecognized driver formats sortable as text.
    return String(value);
  }

  if (type === DatabaseDataType.Boolean || typeof value === 'boolean') {
    return Number(ResultSetApi.getBooleanValue(value));
  }

  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value;
  }

  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function getTimestamp(value: unknown): bigint {
  if (typeof value === 'number') {
    return Temporal.Instant.fromEpochMilliseconds(value).epochNanoseconds;
  }

  // DBeaver can separate the offset with a space and return TIME without a date.
  const text = String(value)
    .trim()
    .replace(/ ([+-])/, '$1');

  const timestamp = /^\d{2}:/.test(text) ? `1970-01-01T${text}` : text;

  if (/[T ]\d{2}:.*[Z+-]/i.test(timestamp)) {
    return Temporal.Instant.from(timestamp).epochNanoseconds;
  }

  // Use a fixed reference for local SQL values so browser DST rules never shift them.
  return Temporal.PlainDateTime.from(timestamp).toZonedDateTime('UTC').epochNanoseconds;
}

function compareValues(a: Exclude<SortValue, null>, b: Exclude<SortValue, null>): number {
  if (typeof a === 'string' && typeof b === 'string') {
    return collator.compare(a, b);
  }

  if (typeof a === 'string' || typeof b === 'string') {
    return typeof a === 'string' ? 1 : -1;
  }

  if (a instanceof Decimal && b instanceof Decimal) {
    return a.comparedTo(b);
  }

  return a < b ? -1 : 1;
}
