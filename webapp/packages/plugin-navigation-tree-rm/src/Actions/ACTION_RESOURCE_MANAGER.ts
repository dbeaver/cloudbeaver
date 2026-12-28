/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createAction } from '@cloudbeaver/core-view';

export const ACTION_RESOURCE_MANAGER = createAction('resource-manager-files-enable', {
  label: 'plugin_navigation_tree_rm_show_files',
  type: 'checkbox',
});
