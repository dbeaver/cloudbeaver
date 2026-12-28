/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_NODE, ENodeFeature } from '@cloudbeaver/core-navigation-tree';
import { getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE } from '@cloudbeaver/plugin-navigation-tree';

import { ACTION_RESET_ALL_USERS_FILTERS, ACTION_RESET_USER_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavFiltersFormService } from './NavFiltersFormService.js';
import { NavFiltersResetService } from './NavFiltersResetService.js';

const NavFiltersTab = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersTab.js').then(m => m.NavFiltersTab));
const NavFiltersPanel = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersPanel.js').then(m => m.NavFiltersPanel));

@injectable(() => [MenuService, LocalizationService, NavFiltersFormService, NavFiltersResetService])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly localizationService: LocalizationService,
    private readonly navFiltersFormService: NavFiltersFormService,
    private readonly navFiltersResetService: NavFiltersResetService,
  ) {
    super();
  }

  override register(): void {
    this.navFiltersFormService.parts.add({
      key: 'user',
      name: 'plugin_navigation_tree_filters_user',
      tab: () => NavFiltersTab,
      panel: () => NavFiltersPanel,
    });

    this.navFiltersFormService.parts.add({
      key: 'allUsers',
      name: 'plugin_navigation_tree_filters_all_users',
      tab: () => NavFiltersTab,
      panel: () => NavFiltersPanel,
      isHidden: (_, context) => !context?.filtersByScope['allUsers'],
    });

    this.menuService.addCreator({
      menus: [MENU_NAV_TREE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_NAV_NODE_ACTIONS],
      isApplicable: context => !!context.get(DATA_CONTEXT_NAV_NODE)?.features?.includes(ENodeFeature.canFilter),
      getItems: (_, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    this.menuService.addCreator({
      menus: [MENU_NAVIGATION_TREE_FILTERS],
      contexts: [DATA_CONTEXT_NAV_NODE],
      getItems: (context, items) => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;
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
          ACTION_RESET_USER_FILTERS,
          ACTION_RESET_ALL_USERS_FILTERS,
        ];
      },
    });

    this.navFiltersResetService.register();
  }
}
