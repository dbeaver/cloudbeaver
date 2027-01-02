/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { createDataGridFormatters } from './createDataGridFormatters.js';

describe('data grid locale formatting', () => {
  const { formatNumber } = createDataGridFormatters('en-US', 10);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test.each(['America/New_York', 'UTC', 'Asia/Tokyo'])('keeps the calendar day of a SQL DATE in %s', timeZone => {
    vi.stubEnv('TZ', timeZone);
    const { dateOnly, dateTime } = createDataGridFormatters('en-US', 10);

    expect(dateTime.format(new Date('2024-01-15T12:30:00'))).toContain('12:30:00');
    expect(dateOnly.format(new Date('2024-01-15'))).toBe('1/15/2024');
    expect(dateOnly.format(new Date('2024-07-01'))).toBe('7/1/2024');
  });

  test('preserves BIGINT and DECIMAL digits beyond JavaScript number precision', () => {
    expect(formatNumber('9007199254740993')).toBe('9,007,199,254,740,993');
    expect(formatNumber('12345678901234567.123456789')).toBe('12,345,678,901,234,567.123456789');
  });

  test('shows small fractions without adding trailing zeroes', () => {
    expect(formatNumber('0.0004')).toBe('0.0004');
    expect(formatNumber('40.712776', 0)).toBe('40.712776');
    expect(formatNumber('4E-7')).toBe('0.0000004');
    expect(formatNumber('1.5E-25')).toBe('0');
  });

  test('limits fraction digits by the setting and positive column scale, rounding ties to even', () => {
    const { formatNumber } = createDataGridFormatters('de-DE', 3);

    expect(formatNumber('1234.5665', 5)).toBe('1.234,566');
    expect(formatNumber('1234.5665', 2)).toBe('1.234,57');
    expect(formatNumber('1234.5675', 0)).toBe('1.234,568');
    expect(createDataGridFormatters('en-US', 0).formatNumber('2.5', 1)).toBe('2');
  });

  test('leaves blank and non-numeric values unchanged', () => {
    expect(formatNumber(' ')).toBe(' ');
    expect(formatNumber('NaN')).toBe('NaN');
    expect(formatNumber('$1.50')).toBe('$1.50');
  });
});
