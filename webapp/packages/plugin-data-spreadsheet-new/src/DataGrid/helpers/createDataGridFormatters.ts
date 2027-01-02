/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataGridFormatters } from '../FormattingContext.js';

function isNumericLiteral(value: string): value is Intl.StringNumericLiteral {
  return value.trim() !== '' && !Number.isNaN(Number(value));
}

export function createDataGridFormatters(locale: string, maxFractionDigits: number): IDataGridFormatters {
  const numberFormats = new Map<number, Intl.NumberFormat>();

  return {
    locale,
    timeOnly: new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }),
    dateTime: new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }),
    dateOnly: new Intl.DateTimeFormat(locale, {
      // Date parses YYYY-MM-DD at UTC midnight. Read the same calendar day in every time zone.
      timeZone: 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }),
    formatNumber(value, scale) {
      if (!isNumericLiteral(value)) {
        return value;
      }

      const digits = scale !== undefined && scale > 0 ? Math.min(scale, maxFractionDigits) : maxFractionDigits;
      let formatter = numberFormats.get(digits);

      if (!formatter) {
        formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: digits, roundingMode: 'halfEven' });
        numberFormats.set(digits, formatter);
      }

      // Keep the original string so BIGINT and DECIMAL values retain their precision.
      return formatter.format(value);
    },
  };
}
