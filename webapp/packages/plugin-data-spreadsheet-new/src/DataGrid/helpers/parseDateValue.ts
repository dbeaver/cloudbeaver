/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { DateTimeKind } from '../FormattingContext.js';
import { detectDateTimeKind } from './detectDateTimeKind.js';

export function parseDateValue(displayValue: string): Date {
  // new Date('YYYY-MM-DD') is midnight in UTC, which is the previous day in the timezones west of UTC
  if (detectDateTimeKind(displayValue) === DateTimeKind.DateOnly) {
    return new Date(`${displayValue}T00:00:00`);
  }

  return new Date(displayValue);
}
