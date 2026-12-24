/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_FILTER_NODE, DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService, DATA_CONTEXT_MENU, getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE, MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import { ACTION_RESET_ALL_USERS_FILTERS, ACTION_RESET_USER_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavFiltersFormService } from './NavFiltersFormService.js';
import { getNavFilterNode } from './NavNodeFilters.js';
import { NavAllUsersFiltersResource, type NavNodeFiltersResource, NavUserFiltersResource } from './NavNodeFiltersResource.js';

const NavFiltersTab = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersTab.js').then(m => m.NavFiltersTab));
const NavFiltersPanel = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersPanel.js').then(m => m.NavFiltersPanel));

@injectable(() => [
  MenuService,
  ActionService,
  LocalizationService,
  NavUserFiltersResource,
  NavAllUsersFiltersResource,
  NavFiltersFormService,
  NotificationService,
])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly localizationService: LocalizationService,
    private readonly navUserFiltersResource: NavUserFiltersResource,
    private readonly navAllUsersFiltersResource: NavAllUsersFiltersResource,
    private readonly navFiltersFormService: NavFiltersFormService,
    private readonly notificationService: NotificationService,
  ) {
    super();
  }

  private async reset(nodePath: string, resource: NavNodeFiltersResource): Promise<void> {
    if (resource.isLoading(nodePath) || !resource.hasFilters(nodePath)) {
      return;
    }

    try {
      await resource.applyFilters(nodePath, { include: [], exclude: [] });
    } catch (exception: any) {
      this.notificationService.logException(exception, 'plugin_navigation_tree_filters_reset_fail');
    }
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
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (context, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    this.menuService.addCreator({
      root: true,
      isApplicable: context => context.hasOwn(DATA_CONTEXT_NAV_FILTER_NODE) && !!getNavFilterNode(context),
      getItems: (_, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    const menus = [MENU_NAVIGATION_TREE_FILTERS, MENU_NAV_TREE_FILTERS_RESET];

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

    this.menuService.addCreator({
      menus,
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (_, items) => [...items, ACTION_RESET_USER_FILTERS, ACTION_RESET_ALL_USERS_FILTERS],
    });

    for (const [action, resource] of [
      [ACTION_RESET_USER_FILTERS, this.navUserFiltersResource],
      [ACTION_RESET_ALL_USERS_FILTERS, this.navAllUsersFiltersResource],
    ] as const) {
      this.actionService.addHandler({
        id: action.id,
        menus,
        actions: [action],
        isActionApplicable: context => {
          const node = getNavFilterNode(context);
          return !!node && (action === ACTION_RESET_USER_FILTERS || this.navAllUsersFiltersResource.canEdit(node.uri));
        },
        getLoader: context =>
          getCachedMapResourceLoaderState(
            resource,
            () => getNavFilterNode(context)?.uri ?? null,
            undefined,
            context.getOwn(DATA_CONTEXT_MENU) === MENU_NAVIGATION_TREE_FILTERS,
          ),
        isDisabled: context => resource.isLoading(getNavFilterNode(context)!.uri),
        isHidden: context => !resource.hasFilters(getNavFilterNode(context)!.uri),
        getActionInfo: context =>
          this.navAllUsersFiltersResource.canEdit(getNavFilterNode(context)!.uri) ? action.info : { label: 'plugin_navigation_tree_filters_reset' },
        handler: context => this.reset(getNavFilterNode(context)!.uri, resource),
      });
    }
  }
}
