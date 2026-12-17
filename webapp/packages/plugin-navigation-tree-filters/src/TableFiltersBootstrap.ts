/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_NAV_NODE_ID, DATA_CONTEXT_NAV_NODES, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { MenuService } from '@cloudbeaver/core-view';

import { createTableFiltersMenuItem } from './NavNodeFilters.js';

@injectable(() => [MenuService, NavNodeManagerService])
export class TableFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly navNodeManagerService: NavNodeManagerService,
  ) {
    super();
  }

  override register(): void {
    this.menuService.addCreator({
      root: true,
      isApplicable: context => context.hasOwn(DATA_CONTEXT_NAV_NODE_ID) && context.hasOwn(DATA_CONTEXT_NAV_NODES),
      getItems: (context, items) => {
        const node = this.navNodeManagerService.getNode(context.getOwn(DATA_CONTEXT_NAV_NODE_ID)!);
        const item = createTableFiltersMenuItem(node);

        return item ? [...items, item] : items;
      },
    });
  }
}
