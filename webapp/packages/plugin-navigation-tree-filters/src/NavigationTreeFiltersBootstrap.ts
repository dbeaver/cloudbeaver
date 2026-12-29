/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_NODE, ENodeFeature } from '@cloudbeaver/core-navigation-tree';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService, getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE } from '@cloudbeaver/plugin-navigation-tree';

import { ACTION_RESET_PRIVATE_FILTERS, ACTION_RESET_SHARED_FILTERS } from './ACTION_RESET_FILTERS.js';
import { MENU_NAVIGATION_TREE_FILTERS } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { getNavFilterMasks, hasNavFilters } from './NavNodeFilters.js';
import { NavPrivateFiltersResource } from './NavPrivateFiltersResource.js';
import { NavSharedFiltersResource } from './NavSharedFiltersResource.js';

const NavigationTreeFiltersDialog = importLazyComponent(() =>
  import('./NavigationTreeFiltersDialog/NavigationTreeFiltersDialog.js').then(m => m.NavigationTreeFiltersDialog),
);

@injectable(() => [
  MenuService,
  LocalizationService,
  CommonDialogService,
  ActionService,
  NavPrivateFiltersResource,
  NavSharedFiltersResource,
  NotificationService,
])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly localizationService: LocalizationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly actionService: ActionService,
    private readonly navPrivateFiltersResource: NavPrivateFiltersResource,
    private readonly navSharedFiltersResource: NavSharedFiltersResource,
    private readonly notificationService: NotificationService,
  ) {
    super();
  }

  override register(): void {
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
              onSelect: () => {
                const dialog = this.commonDialogService.open(
                  NavigationTreeFiltersDialog,
                  { node, onClose: () => this.commonDialogService.rejectDialog(dialog) },
                  { persistent: true },
                );

                return dialog;
              },
            },
          ),
          ACTION_RESET_PRIVATE_FILTERS,
          ACTION_RESET_SHARED_FILTERS,
        ];
      },
    });

    for (const [action, resource] of [
      [ACTION_RESET_PRIVATE_FILTERS, this.navPrivateFiltersResource],
      [ACTION_RESET_SHARED_FILTERS, this.navSharedFiltersResource],
    ] as const) {
      const hasFilters = (nodePath: string) => !resource.isOutdated(nodePath) && hasNavFilters(resource.get(nodePath));

      this.actionService.addHandler({
        id: action.id,
        menus: [MENU_NAVIGATION_TREE_FILTERS],
        contexts: [DATA_CONTEXT_NAV_NODE],
        actions: [action],
        isActionApplicable: context =>
          action === ACTION_RESET_PRIVATE_FILTERS || this.navSharedFiltersResource.canEdit(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        getLoader: context => getCachedMapResourceLoaderState(resource, () => context.get(DATA_CONTEXT_NAV_NODE)?.uri ?? null, undefined, true),
        isDisabled: context => resource.isLoading(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        isHidden: context => !hasFilters(context.get(DATA_CONTEXT_NAV_NODE)!.uri),
        getActionInfo: context =>
          this.navSharedFiltersResource.canEdit(context.get(DATA_CONTEXT_NAV_NODE)!.uri)
            ? action.info
            : { label: 'plugin_navigation_tree_filters_reset' },
        handler: async context => {
          const { uri } = context.get(DATA_CONTEXT_NAV_NODE)!;

          if (resource.isLoading(uri) || !hasFilters(uri)) {
            return;
          }

          try {
            await resource.applyFilters(uri, getNavFilterMasks());
          } catch (exception: any) {
            this.notificationService.logException(exception, 'plugin_navigation_tree_filters_reset_fail');
          }
        },
      });
    }
  }
}
