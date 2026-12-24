/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_FILTER_NODE, DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE } from '@cloudbeaver/plugin-navigation-tree';

import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavFiltersFormService } from './NavFiltersFormService.js';
import { getNavFilterNode } from './NavNodeFilters.js';

@injectable(() => [MenuService, LocalizationService, NavFiltersFormService])
export class NavFiltersMenuService {
  constructor(
    private readonly menuService: MenuService,
    private readonly localizationService: LocalizationService,
    private readonly navFiltersFormService: NavFiltersFormService,
  ) {}

  register(): void {
    this.menuService.addCreator({
      menus: [MENU_NAV_TREE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_NAV_NODE_ACTIONS],
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (_, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    this.menuService.addCreator({
      root: true,
      isApplicable: context => context.hasOwn(DATA_CONTEXT_NAV_FILTER_NODE) && !!getNavFilterNode(context),
      getItems: (_, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    this.menuService.setHandler({
      id: 'navigation-tree-filters',
      menus: [MENU_NAVIGATION_TREE_FILTERS],
      getInfo: (context, menu) => {
        const node = context.get(DATA_CONTEXT_NAV_FILTER_NODE);

        if (!node) {
          return menu.info;
        }

        const status = this.localizationService.translate(
          node.filtered ? 'plugin_navigation_tree_filtered' : 'plugin_navigation_tree_filters_navigator',
        );

        const name = node.name ?? '';

        return {
          ...menu.info,
          label: `${status} · ${getMenuLabelClipped(name).clippedLabel}`,
          tooltip: `${status} · ${name}`,
        };
      },
    });

    this.menuService.addCreator({
      menus: [MENU_NAVIGATION_TREE_FILTERS],
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (context, items) => {
        const node = getNavFilterNode(context)!;
        const { clippedLabel: clippedNodeName } = getMenuLabelClipped(node.name ?? '');
        const fullLabel = this.localizationService.translate('plugin_navigation_tree_filters_configuration', undefined, { name: node.name ?? '' });
        const clippedLabel = this.localizationService.translate('plugin_navigation_tree_filters_configuration', undefined, { name: clippedNodeName });
        const tooltip = fullLabel !== clippedLabel ? fullLabel : undefined;

        return [
          ...items,
          new MenuBaseItem(
            {
              id: 'configure-filter',
              label: `${clippedLabel}...`,
              tooltip,
            },
            {
              onSelect: () => this.navFiltersFormService.open(node),
            },
          ),
        ];
      },
    });
  }
}
