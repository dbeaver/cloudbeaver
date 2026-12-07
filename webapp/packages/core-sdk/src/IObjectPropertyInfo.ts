/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { Condition, ObjectPropertyInfo } from './sdk.js';

export type ObjectPropertyOptionValue = string | boolean;
export type ObjectPropertyOption = ObjectPropertyOptionValue | { displayName: string; value: ObjectPropertyOptionValue };

export type ObjectPropertyConstraints = {
  min?: number | null;
  max?: number | null;
};

export interface IObjectPropertyInfo extends Omit<
  ObjectPropertyInfo,
  | 'id'
  | 'displayName'
  | 'description'
  | 'hint'
  | 'category'
  | 'dataType'
  | 'value'
  | 'defaultValue'
  | 'validValues'
  | 'constraints'
  | 'conditions'
  | 'supportedConfigurationTypes'
> {
  id?: string | null;
  displayName?: string | null;
  description?: string | null;
  hint?: string | null;
  category?: string | null;
  dataType?: string | null;
  value?: unknown;
  defaultValue?: unknown;
  validValues?: unknown[] | null;
  constraints?: ObjectPropertyConstraints | null;
  conditions?: Condition[] | null;
  supportedConfigurationTypes?: string[] | null;
}
