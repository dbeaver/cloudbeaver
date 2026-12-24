/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService, DATA_CONTEXT_MENU, MenuService } from '@cloudbeaver/core-view';
import { MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import { ACTION_RESET_ALL_USERS_FILTERS, ACTION_RESET_USER_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavAllUsersFiltersResource } from './NavAllUsersFiltersResource.js';
import { getNavFilterNode } from './NavNodeFilters.js';
import { type NavNodeFiltersResource, NavUserFiltersResource } from './NavUserFiltersResource.js';

@injectable(() => [MenuService, ActionService, NavUserFiltersResource, NavAllUsersFiltersResource, NotificationService])
export class NavFiltersResetService {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly navUserFiltersResource: NavUserFiltersResource,
    private readonly navAllUsersFiltersResource: NavAllUsersFiltersResource,
    private readonly notificationService: NotificationService,
  ) {}

  register(): void {
    const menus = [MENU_NAVIGATION_TREE_FILTERS, MENU_NAV_TREE_FILTERS_RESET];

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
}
