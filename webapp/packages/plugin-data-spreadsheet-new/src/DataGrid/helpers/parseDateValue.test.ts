/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { parseDateValue } from './parseDateValue.js';

describe('parseDateValue', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe.each(['America/New_York', 'UTC', 'Asia/Tokyo'])('in %s', timeZone => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
    });

    test('should keep the day of a date-only value', () => {
      const format = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone });

      expect(format.format(parseDateValue('2024-01-15'))).toBe('1/15/2024');
      expect(format.format(parseDateValue('2024-07-01'))).toBe('7/1/2024');
    });

    test('should keep the day and the time of a datetime value', () => {
      const date = parseDateValue('2024-01-15 22:20:30');

      expect([date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]).toEqual([15, 22, 20, 30]);
    });
  });

  test('should return an invalid date for values that are not dates', () => {
    expect(parseDateValue('').getTime()).toBeNaN();
    expect(parseDateValue('infinity').getTime()).toBeNaN();
    expect(parseDateValue('0000-00-00').getTime()).toBeNaN();
  });
});
