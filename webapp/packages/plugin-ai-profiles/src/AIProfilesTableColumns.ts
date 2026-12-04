/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH,
  ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH,
} from '@cloudbeaver/core-administration';

export const SELECT_COLUMN = { key: 'select', label: '', width: ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH };
export const NAME_COLUMN = { key: 'name', minWidth: 160, width: ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH };
export const ENGINE_COLUMN = { key: 'engine', minWidth: 160 };
