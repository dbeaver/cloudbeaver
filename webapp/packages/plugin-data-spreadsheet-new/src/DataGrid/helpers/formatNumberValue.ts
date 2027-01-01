/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export function createNumberFormat(locale: string): Intl.NumberFormat {
  // The default is 3 fraction digits. 20 and 21 are the largest values supported by all browsers,
  // 'morePrecision' keeps the significant digits of the values that are smaller than 1e-20
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 20, maximumSignificantDigits: 21, roundingPriority: 'morePrecision' });
}

export function formatNumberValue(numberFormat: Intl.NumberFormat, displayValue: string): string {
  if (displayValue.trim() === '' || isNaN(Number(displayValue))) {
    return displayValue;
  }

  // The string is passed as is, a conversion to number loses digits of BIGINT and DECIMAL values
  return numberFormat.format(displayValue as Intl.StringNumericLiteral);
}
