/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

export function getPropertyValue(property: IObjectPropertyInfo): string | number | boolean {
  const value = property.value;

  if (!value) {
    return '';
  }

  const displayValue = typeof value === 'object' && 'displayValue' in value ? value.displayValue : undefined;
  const fullName = typeof value === 'object' && 'fullName' in value ? value.fullName : undefined;
  const display = typeof value === 'object' ? displayValue || fullName || '' : value;

  if (typeof display === 'string' || typeof display === 'number' || typeof display === 'boolean') {
    return display;
  }

  throw new TypeError('Unsupported execution plan property display value');
}
