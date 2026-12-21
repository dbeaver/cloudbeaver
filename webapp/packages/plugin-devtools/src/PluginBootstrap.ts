/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EAdminPermission, PermissionsService } from '@cloudbeaver/core-root';
import { ActionService, DATA_CONTEXT_SUBMENU_ITEM, MenuBaseItem, MenuService } from '@cloudbeaver/core-view';
import { TOP_NAV_BAR_SETTINGS_MENU } from '@cloudbeaver/plugin-settings-menu';
import { MENU_USER_PROFILE } from '@cloudbeaver/plugin-user-profile';

import { ACTION_DEVTOOLS } from './actions/ACTION_DEVTOOLS.js';
import { ACTION_DEVTOOLS_MODE_CONFIGURATION } from './actions/ACTION_DEVTOOLS_MODE_CONFIGURATION.js';
import { ACTION_DEVTOOLS_MODE_DISTRIBUTED } from './actions/ACTION_DEVTOOLS_MODE_DISTRIBUTED.js';
import { ACTION_DEVTOOLS_OVERRIDE } from './actions/ACTION_DEVTOOLS_OVERRIDE.js';
import { DevToolsService } from './DevToolsService.js';
import { MENU_DEVTOOLS } from './menu/MENU_DEVTOOLS.js';
import { MENU_PLUGINS } from './menu/MENU_PLUGINS.js';
import { MENU_RESOURCE } from './menu/MENU_RESOURCE.js';
import { ResourceSubMenuItem } from './menu/ResourceSubMenuItem.js';

@injectable(() => [MenuService, ActionService, DevToolsService, PermissionsService])
export class PluginBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly devToolsService: DevToolsService,
    private readonly permissionsService: PermissionsService,
  ) {
    super();
  }

  override register(): void {
    this.menuService.setHandler({
      id: 'devtools-settings-menu',
      menus: [MENU_USER_PROFILE],
      isHidden: () => !this.devToolsService.isEnabled,
    });

    this.menuService.addCreator({
      menus: [TOP_NAV_BAR_SETTINGS_MENU],
      isApplicable: () => this.permissionsService.has(EAdminPermission.admin) && this.devToolsService.isEnabled,
      getItems: (context, items) => [ACTION_DEVTOOLS, ...items],
    });

    this.menuService.addCreator({
      menus: [MENU_USER_PROFILE],
      isApplicable: () => this.devToolsService.isEnabled,
      getItems: (context, items) => [MENU_DEVTOOLS, ...items],
    });

    this.menuService.addCreator({
      menus: [MENU_DEVTOOLS],
      getItems: (context, items) => [
        ACTION_DEVTOOLS_OVERRIDE,
        ACTION_DEVTOOLS_MODE_DISTRIBUTED,
        ACTION_DEVTOOLS_MODE_CONFIGURATION,
        MENU_PLUGINS,
        ...items,
      ],
    });

    this.actionService.addHandler({
      id: 'devtools-mode-configuration',
      actions: [ACTION_DEVTOOLS_MODE_CONFIGURATION],
      isChecked: () => this.devToolsService.isConfiguration,
      isDisabled: () => !this.devToolsService.isOverride,
      handler: () => {
        this.devToolsService.setConfigurationMode(!this.devToolsService.isConfiguration);
      },
    });

    this.actionService.addHandler({
      id: 'devtools-mode-distributed',
      actions: [ACTION_DEVTOOLS_MODE_DISTRIBUTED],
      isChecked: () => this.devToolsService.isDistributed,
      isDisabled: () => !this.devToolsService.isOverride,
      handler: () => {
        this.devToolsService.setDistributedMode(!this.devToolsService.isDistributed);
      },
    });

    this.actionService.addHandler({
      id: 'devtools-override',
      actions: [ACTION_DEVTOOLS_OVERRIDE],
      isChecked: () => this.devToolsService.isOverride,
      handler: () => {
        this.devToolsService.setOverride(!this.devToolsService.isOverride);
      },
    });

    this.menuService.addCreator({
      menus: [MENU_RESOURCE],
      isApplicable: context => context.get(DATA_CONTEXT_SUBMENU_ITEM) instanceof ResourceSubMenuItem,
      getItems: (context, items) => {
        const item = context.get(DATA_CONTEXT_SUBMENU_ITEM) as ResourceSubMenuItem;

        return [
          new MenuBaseItem(
            {
              id: 'markOutdated',
              label: 'Mark outdated',
              tooltip: 'Outdate resource',
            },
            {
              onSelect: item.invalidate,
            },
          ),
          ...items,
        ];
      },
    });
  }
}
