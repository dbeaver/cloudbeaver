/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { DatabaseDataType } from '@dbeaver/database-commons';
import { isResultSetBinaryValue, isResultSetComplexValue, isResultSetContentValue, ResultSetApi } from '@dbeaver/result-set-api';

import type { IResultSetValue } from '../Actions/ResultSet/ResultSetFormatAction.js';

type DataValue = string | number | boolean | null;
export type DataValueComparator = (left: DataValue, right: DataValue) => number;

const collator = new Intl.Collator();

function compareText(left: DataValue, right: DataValue): number {
  return collator.compare(String(left), String(right));
}

function parseDecimal(value: DataValue) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(value).trim());

  if (!match) {
    return null;
  }

  const [, sign, integer = '', fraction = '', exponent = '0'] = match;
  const digits = (integer + fraction).replace(/^0+/, '');
  const direction = sign === '-' ? -1 : 1;

  return {
    sign: digits.length === 0 ? 0 : direction,
    magnitude: digits.length - fraction.length + Number(exponent),
    digits,
  };
}

function compareNumbers(left: DataValue, right: DataValue): number {
  const a = Number(left);
  const b = Number(right);

  if (Number.isNaN(a) || Number.isNaN(b)) {
    return compareText(left, right);
  }

  if (a !== b) {
    return a - b;
  }

  // Distinct DECIMAL and BIGINT strings can round to the same JavaScript number.
  const x = parseDecimal(left);
  const y = parseDecimal(right);

  if (!x || !y) {
    return 0;
  }

  if (x.sign !== y.sign || x.sign === 0) {
    return x.sign - y.sign;
  }

  const length = Math.max(x.digits.length, y.digits.length);
  const order = x.magnitude - y.magnitude || compareLexicographically(x.digits.padEnd(length, '0'), y.digits.padEnd(length, '0'));

  return order === 0 ? 0 : x.sign * order;
}

function parseDate(value: DataValue) {
  const text = String(value);
  // Date.parse only preserves milliseconds. Keep finer digits separate from the timezone offset.
  const match = /(:\d{2}\.\d{3})(\d+)/.exec(text);

  return {
    milliseconds: Date.parse(match ? text.replace(match[0], match[1]!) : text),
    remainder: match?.[2] ?? '',
  };
}

function compareDates(left: DataValue, right: DataValue): number {
  const a = parseDate(left);
  const b = parseDate(right);

  if (Number.isNaN(a.milliseconds) || Number.isNaN(b.milliseconds)) {
    return compareText(left, right);
  }

  if (a.milliseconds !== b.milliseconds) {
    return a.milliseconds - b.milliseconds;
  }

  const length = Math.max(a.remainder.length, b.remainder.length);

  return compareLexicographically(a.remainder.padEnd(length, '0'), b.remainder.padEnd(length, '0'));
}

function compareTimes(left: DataValue, right: DataValue): number {
  return compareDates(`1970-01-01T${left}`, `1970-01-01T${right}`);
}

function compareBooleans(left: DataValue, right: DataValue): number {
  return Number(ResultSetApi.getBooleanValue(left)) - Number(ResultSetApi.getBooleanValue(right));
}

function compareLexicographically(left: DataValue, right: DataValue): number {
  const a = String(left);
  const b = String(right);

  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
}

function getValue(value: IResultSetValue | undefined): DataValue {
  if (isResultSetBinaryValue(value)) {
    try {
      return atob(value.binary);
    } catch {
      return value.binary;
    }
  }

  if (isResultSetContentValue(value)) {
    return value.text ?? null;
  }

  if (isResultSetComplexValue(value)) {
    value = value.value;
  }

  if (value == null) {
    return null;
  }

  return typeof value === 'object' ? JSON.stringify(value) : value;
}

@injectable()
export class DataValueComparatorService {
  private readonly comparators: Record<DatabaseDataType, DataValueComparator> = {
    [DatabaseDataType.Binary]: compareLexicographically,
    [DatabaseDataType.Boolean]: compareBooleans,
    [DatabaseDataType.Date]: compareDates,
    [DatabaseDataType.DateTime]: compareDates,
    [DatabaseDataType.Time]: compareTimes,
    [DatabaseDataType.Number]: compareNumbers,
    [DatabaseDataType.String]: compareText,
    [DatabaseDataType.Null]: (left, right) => Number(left !== null) - Number(right !== null),
  };

  register(type: DatabaseDataType, comparator: DataValueComparator): void {
    this.comparators[type] = comparator;
  }

  getComparator(type: DatabaseDataType): (left: IResultSetValue | undefined, right: IResultSetValue | undefined) => number {
    const compare = this.comparators[type];
    const compareNulls = this.comparators[DatabaseDataType.Null];

    return (left, right) => {
      const a = getValue(left);
      const b = getValue(right);

      if (a === b) {
        return 0;
      }

      return a === null || b === null ? compareNulls(a, b) : compare(a, b);
    };
  }
}
