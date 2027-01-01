/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { INTEGER_FORMATTER } from '@cloudbeaver/core-localization';
import { getObjectPropertyDisplayValue, type IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

const INTEGER_TYPES = ['byte', 'short', 'int', 'integer', 'long', 'biginteger'];
const INTEGER_PATTERN = /^-?\d+$/;

export function formatObjectPropertyValue(property: IObjectPropertyInfo): string {
  const value = getObjectPropertyDisplayValue(property);
  const dataType = property.dataType?.toLowerCase();

  if (dataType && INTEGER_TYPES.includes(dataType) && INTEGER_PATTERN.test(value)) {
    return INTEGER_FORMATTER.format(BigInt(value));
  }

  return value;
}
