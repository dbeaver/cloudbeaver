/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { createMenu, MenuSubMenuItem } from '@cloudbeaver/core-view';

export const MENU_NAVIGATION_TREE_FILTERS = createMenu('navigation-tree-filters', {
  icon: 'filter',
  label: 'plugin_navigation_tree_filters_title',
});

export class TableFiltersMenuItem extends MenuSubMenuItem {
  constructor(readonly node: NavNode) {
    super({ menu: MENU_NAVIGATION_TREE_FILTERS });
  }
}
