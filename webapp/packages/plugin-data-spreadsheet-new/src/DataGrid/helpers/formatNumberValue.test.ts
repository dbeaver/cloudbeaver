/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { createNumberFormat, formatNumberValue } from './formatNumberValue.js';

describe('formatNumberValue', () => {
  const numberFormat = createNumberFormat('en-US');

  test('should keep all digits of integers above Number.MAX_SAFE_INTEGER', () => {
    expect(formatNumberValue(numberFormat, '9007199254740993')).toBe('9,007,199,254,740,993');
    expect(formatNumberValue(numberFormat, '-1234567890123456789')).toBe('-1,234,567,890,123,456,789');
    expect(formatNumberValue(numberFormat, '12345678901234567890123456789012345678')).toBe('12,345,678,901,234,567,890,123,456,789,012,345,678');
  });

  test('should keep all fraction digits', () => {
    expect(formatNumberValue(numberFormat, '0.0004')).toBe('0.0004');
    expect(formatNumberValue(numberFormat, '40.712776')).toBe('40.712776');
    expect(formatNumberValue(numberFormat, '12345678901234567.123456789')).toBe('12,345,678,901,234,567.123456789');
    expect(formatNumberValue(numberFormat, '4E-7')).toBe('0.0000004');
    expect(formatNumberValue(numberFormat, '1.5E-25')).toBe('0.00000000000000000000000015');
  });

  test('should use separators of the locale', () => {
    expect(formatNumberValue(createNumberFormat('de-DE'), '1234567.0004')).toBe('1.234.567,0004');
  });

  test('should format numbers without extra digits', () => {
    expect(formatNumberValue(numberFormat, '0')).toBe('0');
    expect(formatNumberValue(numberFormat, '99.5')).toBe('99.5');
    expect(formatNumberValue(numberFormat, '1234567')).toBe('1,234,567');
  });

  test('should return values that are not numbers as is', () => {
    expect(formatNumberValue(numberFormat, '')).toBe('');
    expect(formatNumberValue(numberFormat, ' ')).toBe(' ');
    expect(formatNumberValue(numberFormat, 'NaN')).toBe('NaN');
    expect(formatNumberValue(numberFormat, '$1.50')).toBe('$1.50');
  });
});
