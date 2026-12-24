/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createAction } from '@cloudbeaver/core-view';

export const ACTION_RESET_USER_FILTERS = createAction('reset-user-filters', {
  label: 'plugin_navigation_tree_filters_reset_user',
});

export const ACTION_RESET_ALL_USERS_FILTERS = createAction('reset-all-users-filters', {
  label: 'plugin_navigation_tree_filters_reset_all_users',
});
