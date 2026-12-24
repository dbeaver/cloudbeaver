/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { ActionService, DATA_CONTEXT_SUBMENU_ITEM, getMenuLabelClipped, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { ACTION_RESET_FILTERS, DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE } from '@cloudbeaver/plugin-navigation-tree';

import { getNavFiltersFormPart } from './getNavFiltersFormPart.js';
import { MENU_NAVIGATION_TREE_FILTERS, TableFiltersMenuItem } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { NavFiltersFormService } from './NavFiltersFormService.js';
import { canFilter, getNavFilterNode, type NavFilterScope } from './NavNodeFilters.js';
import { NavNodeFiltersResource } from './NavNodeFiltersResource.js';

const NavigationTreeFiltersDialog = importLazyComponent(() =>
  import('./NavigationTreeFiltersDialog/NavigationTreeFiltersDialog.js').then(m => m.NavigationTreeFiltersDialog),
);

const NavFiltersTab = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersTab.js').then(m => m.NavFiltersTab));
const NavFiltersPanel = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersPanel.js').then(m => m.NavFiltersPanel));

@injectable(() => [
  CommonDialogService,
  MenuService,
  ActionService,
  LocalizationService,
  NavNodeFiltersResource,
  NavFiltersFormService,
  NotificationService,
])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly commonDialogService: CommonDialogService,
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
    if (this.navNodeFiltersResource.isLoading(nodePath)) {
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
      isHidden: (_, context) => !context || !this.navNodeFiltersResource.canEditShared(context.formState.state.nodePath),
    });

    const getResetPath = (context: IDataContextProvider) => context.get(DATA_CONTEXT_NAV_NODE)!.uri;
    const getResetScope = (context: IDataContextProvider) => this.navNodeFiltersResource.getResetScopes(getResetPath(context))[0];

    this.actionService.addHandler({
      id: 'reset-navigator-filters',
      actions: [ACTION_RESET_FILTERS],
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => {
        const node = context.get(DATA_CONTEXT_NAV_NODE);
        return canFilter(node) && node.filtered;
      },
      getLoader: context => getCachedMapResourceLoaderState(this.navNodeFiltersResource, () => getResetPath(context)),
      isHidden: context => !getResetScope(context),
      getActionInfo: (context, action) => {
        const scope = getResetScope(context);
        return scope ? { label: this.getResetLabel(getResetPath(context), scope) } : action.info;
      },
      handler: async context => {
        const scope = getResetScope(context);

        if (scope) {
          await this.reset(getResetPath(context), scope);
        }
      },
    });

    this.menuService.addCreator({
      menus: [MENU_NAV_TREE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_NAV_NODE_ACTIONS],
      isApplicable: context => !!getNavFilterNode(context),
      getItems: (context, items) => [...items, MENU_NAVIGATION_TREE_FILTERS],
    });

    this.menuService.setHandler({
      id: 'navigation-tree-filters',
      menus: [MENU_NAVIGATION_TREE_FILTERS],
      isApplicable: context => !!getNavFilterNode(context),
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
      getLoader: context =>
        getCachedMapResourceLoaderState(this.navNodeFiltersResource, () => getNavFilterNode(context)?.uri ?? null, undefined, true),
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

        const actions = [
          new MenuBaseItem(
            {
              id: 'configure-filter',
              label: `${clippedLabel}...`,
              tooltip,
            },
            {
              onSelect: async () => {
                const formState = this.navFiltersFormService.create(node.uri);

                try {
                  const part = getNavFiltersFormPart(formState);
                  await part.load();

                  if (part.exception) {
                    this.notificationService.logException(part.exception, 'plugin_navigation_tree_filters_load_fail');
                    return;
                  }

                  const dialog = this.commonDialogService.open(
                    NavigationTreeFiltersDialog,
                    { node, formState, onClose: () => this.commonDialogService.rejectDialog(dialog) },
                    { persistent: true },
                  );

                  await dialog;
                } finally {
                  await formState.dispose();
                }
              },
            },
          ),
        ];

        for (const scope of this.navNodeFiltersResource.getResetScopes(node.uri)) {
          actions.push(
            new MenuBaseItem(
              {
                id: scope === 'shared' ? 'reset-shared-filter' : 'reset-filter',
                label: this.getResetLabel(node.uri, scope),
              },
              {
                onSelect: () => this.reset(node.uri, scope),
              },
            ),
          );
        }

        return [...items, ...actions];
      },
    });
  }
}
