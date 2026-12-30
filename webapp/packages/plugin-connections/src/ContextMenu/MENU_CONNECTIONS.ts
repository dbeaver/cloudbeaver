/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createMenu } from '@cloudbeaver/core-view';

export const MENU_CONNECTIONS = createMenu('connections', {
  label: 'plugin_connections_menu_connections_label',
  icon: '/icons/plugin_connections_menu_sm.svg',
  tooltip: 'plugin_connections_menu_connections_label',
});
