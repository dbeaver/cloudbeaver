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
import { DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService, DATA_CONTEXT_SUBMENU_ITEM, getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE, MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import { ACTION_RESET_FILTERS, ACTION_RESET_SHARED_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS, TableFiltersMenuItem } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavFiltersFormService } from './NavFiltersFormService.js';
import { getNavFilterNode, type NavFilterScope } from './NavNodeFilters.js';
import { NavNodeFiltersResource } from './NavNodeFiltersResource.js';

const NavFiltersTab = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersTab.js').then(m => m.NavFiltersTab));
const NavFiltersPanel = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersPanel.js').then(m => m.NavFiltersPanel));

@injectable(() => [MenuService, ActionService, LocalizationService, NavNodeFiltersResource, NavFiltersFormService, NotificationService])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly localizationService: LocalizationService,
    private readonly navNodeFiltersResource: NavNodeFiltersResource,
    private readonly navFiltersFormService: NavFiltersFormService,
    private readonly notificationService: NotificationService,
  ) {
    super();
  }

  private getResetLabel(nodePath: string, scope: NavFilterScope): string {
    if (scope === 'shared') {
      return 'plugin_navigation_tree_filters_reset_shared';
    }

    return this.navNodeFiltersResource.canEditShared(nodePath) ? 'plugin_navigation_tree_filters_reset_user' : 'plugin_navigation_tree_filters_reset';
  }

  private async reset(nodePath: string, scope: NavFilterScope): Promise<void> {
    if (this.navNodeFiltersResource.isLoading(nodePath) || !this.navNodeFiltersResource.getResetScopes(nodePath).includes(scope)) {
      return;
    }

    try {
      await this.navNodeFiltersResource.applyFilters(nodePath, scope, { include: [], exclude: [] });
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
      key: 'shared',
      name: 'plugin_navigation_tree_filters_shared',
      tab: () => NavFiltersTab,
      panel: () => NavFiltersPanel,
      isHidden: (_, context) => !context?.filtersByScope['shared'],
    });

    this.menuService.addCreator({
      menus: [MENU_NAV_TREE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_NAV_NODE_ACTIONS],
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (context, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    const menus = [MENU_NAVIGATION_TREE_FILTERS, MENU_NAV_TREE_FILTERS_RESET];

    this.menuService.setHandler({
      id: 'navigation-tree-filters',
      menus,
      isApplicable: context => !!getNavFilterNode(context),
      getLoader: (context, menu) =>
        getCachedMapResourceLoaderState(
          this.navNodeFiltersResource,
          () => getNavFilterNode(context)?.uri ?? null,
          undefined,
          menu === MENU_NAVIGATION_TREE_FILTERS,
        ),
      getInfo: (context, menu) => {
        const item = context.get(DATA_CONTEXT_SUBMENU_ITEM);

        if (!(item instanceof TableFiltersMenuItem)) {
          return menu.info;
        }

        const { node } = item;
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
      getItems: (_, items) => [...items, ACTION_RESET_FILTERS, ACTION_RESET_SHARED_FILTERS],
    });

    for (const [action, scope] of [
      [ACTION_RESET_FILTERS, 'user'],
      [ACTION_RESET_SHARED_FILTERS, 'shared'],
    ] as const) {
      this.actionService.addHandler({
        id: action.id,
        menus,
        actions: [action],
        isActionApplicable: context => {
          const node = getNavFilterNode(context);
          return !!node && (scope === 'user' || this.navNodeFiltersResource.canEditShared(node.uri));
        },
        isDisabled: context => this.navNodeFiltersResource.isLoading(getNavFilterNode(context)!.uri),
        isHidden: context => !this.navNodeFiltersResource.getResetScopes(getNavFilterNode(context)!.uri).includes(scope),
        getActionInfo: context => ({ label: this.getResetLabel(getNavFilterNode(context)!.uri, scope) }),
        handler: context => this.reset(getNavFilterNode(context)!.uri, scope),
      });
    }
  }
}
