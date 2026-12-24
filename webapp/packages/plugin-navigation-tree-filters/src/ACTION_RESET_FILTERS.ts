/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createAction } from '@cloudbeaver/core-view';

export const ACTION_RESET_FILTERS = createAction('reset-filters', {
  label: 'ui_reset',
});

export const ACTION_RESET_SHARED_FILTERS = createAction('reset-shared-filters', {
  label: 'ui_reset',
});
