/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService } from '@cloudbeaver/core-view';

import { ACTION_RESET_ALL_USERS_FILTERS, ACTION_RESET_USER_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavAllUsersFiltersResource } from './NavAllUsersFiltersResource.js';
import type { NavNodeFiltersResource } from './NavNodeFiltersResource.js';
import { NavUserFiltersResource } from './NavUserFiltersResource.js';

@injectable(() => [ActionService, NavUserFiltersResource, NavAllUsersFiltersResource, NotificationService])
export class NavFiltersResetService {
  constructor(
    private readonly actionService: ActionService,
    private readonly navUserFiltersResource: NavUserFiltersResource,
    private readonly navAllUsersFiltersResource: NavAllUsersFiltersResource,
    private readonly notificationService: NotificationService,
  ) {}

  register(): void {
    for (const [action, resource] of [
      [ACTION_RESET_USER_FILTERS, this.navUserFiltersResource],
      [ACTION_RESET_ALL_USERS_FILTERS, this.navAllUsersFiltersResource],
    ] as const) {
      this.actionService.addHandler({
        id: action.id,
        menus: [MENU_NAVIGATION_TREE_FILTERS],
        contexts: [DATA_CONTEXT_NAV_NODE],
        actions: [action],
        isActionApplicable: context =>
          action === ACTION_RESET_USER_FILTERS || this.navAllUsersFiltersResource.canEdit(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        getLoader: context => getCachedMapResourceLoaderState(resource, () => context.get(DATA_CONTEXT_NAV_NODE)?.uri ?? null, undefined, true),
        isDisabled: context => resource.isLoading(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        isHidden: context => !resource.hasFilters(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        getActionInfo: context =>
          this.navAllUsersFiltersResource.canEdit(context.get(DATA_CONTEXT_NAV_NODE)!.uri)
            ? action.info
            : { label: 'plugin_navigation_tree_filters_reset' },
        handler: context => this.reset(context.get(DATA_CONTEXT_NAV_NODE)!.uri, resource),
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
