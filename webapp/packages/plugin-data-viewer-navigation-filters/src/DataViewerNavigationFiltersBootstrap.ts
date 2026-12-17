/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { MenuService } from '@cloudbeaver/core-view';
import {
  ContainerDataSource,
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_SIMPLE,
  DATA_VIEWER_DATA_MODEL_ACTIONS_MENU,
  DatabaseDataFeature,
} from '@cloudbeaver/plugin-data-viewer';
import { createTableFiltersMenuItem } from '@cloudbeaver/plugin-navigation-tree-filters';

@injectable(() => [MenuService, NavNodeManagerService])
export class DataViewerNavigationFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly navNodeManagerService: NavNodeManagerService,
  ) {
    super();
  }

  override register(): void {
    this.menuService.addCreator({
      menus: [DATA_VIEWER_DATA_MODEL_ACTIONS_MENU],
      contexts: [DATA_CONTEXT_DV_DDM],
      getItems: (context, items) => {
        const { source } = context.get(DATA_CONTEXT_DV_DDM)!;

        if (context.get(DATA_CONTEXT_DV_SIMPLE) || !(source instanceof ContainerDataSource) || source.hasFeature(DatabaseDataFeature.References)) {
          return items;
        }

        const path = source.options?.containerNodePath;
        const node = path ? this.navNodeManagerService.getNode(path) : undefined;
        const item = createTableFiltersMenuItem(node && this.navNodeManagerService.getParent(node));

        return item ? [...items, item] : items;
      },
    });
  }
}
