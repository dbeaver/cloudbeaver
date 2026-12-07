/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { getObjectPropertyType, type ObjectPropertyControlInfo, type ObjectPropertyType } from './getObjectPropertyType.js';
import type { ObjectPropertyOption, ObjectPropertyOptionValue } from './IObjectPropertyInfo.js';

export function getObjectPropertyValue(property: ObjectPropertyControlInfo & { readonly value?: unknown }) {
  const controlType = getObjectPropertyType(property);
  return getValue(property.value, controlType);
}

export function getObjectPropertyDefaultValue(property: ObjectPropertyControlInfo & { readonly defaultValue?: unknown }) {
  const controlType = getObjectPropertyType(property);
  return getValue(property.defaultValue, controlType);
}

export function getObjectPropertyDisplayValue(property: ObjectPropertyControlInfo & { readonly value?: unknown }) {
  const controlType = getObjectPropertyType(property);
  return String(getValue(property.value, controlType));
}

function getValue(value: unknown, controlType: ObjectPropertyType): any {
  const checkbox = controlType === 'checkbox';

  if (value === null || value === undefined) {
    return checkbox ? false : '';
  }

  if (typeof value === 'boolean') {
    return checkbox ? value : String(value);
  }

  if (typeof value === 'string') {
    return checkbox ? value.toLowerCase() === 'true' : value;
  }

  if (Array.isArray(value)) {
    return `[${value.map(v => getValue(v, controlType)).join(', ')}]`;
  }

  const optionValue = typeof value === 'object' && 'value' in value ? value.value : undefined;
  const displayName = typeof value === 'object' && 'displayName' in value ? value.displayName : undefined;

  return optionValue || displayName || JSON.stringify(value);
}

export function isObjectPropertyOption(option: unknown): option is ObjectPropertyOption {
  return (
    typeof option === 'string' ||
    typeof option === 'boolean' ||
    (typeof option === 'object' &&
      option !== null &&
      'displayName' in option &&
      typeof option.displayName === 'string' &&
      'value' in option &&
      (typeof option.value === 'string' || typeof option.value === 'boolean'))
  );
}

export function getObjectPropertyOptionValue(option: ObjectPropertyOption): ObjectPropertyOptionValue;
export function getObjectPropertyOptionValue(option: unknown): unknown;

export function getObjectPropertyOptionValue(option: unknown): unknown {
  if (typeof option === 'object' && option !== null) {
    return 'value' in option ? option.value : undefined;
  }

  return option;
}

export function getObjectPropertyOptionName(option: unknown): string {
  if (typeof option === 'object' && option !== null) {
    if ('displayName' in option && typeof option.displayName === 'string') {
      return option.displayName;
    }

    throw new TypeError('Object property option has no string display name');
  }

  if (option === null || option === undefined) {
    return '';
  }

  return String(option);
}
