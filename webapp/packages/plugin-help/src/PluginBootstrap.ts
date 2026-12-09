/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppScreenService, type SkipNavService } from '@cloudbeaver/core-app';
import { ActionSnackbar, importLazyComponent } from '@cloudbeaver/core-blocks';
import type { LocalStorageSaveService } from '@cloudbeaver/core-browser';
import { Bootstrap } from '@cloudbeaver/core-di';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { ENotificationType, type INotification, type NotificationService } from '@cloudbeaver/core-events';
import type { ScreenService } from '@cloudbeaver/core-routing';
import { type ActionService, menuExtractItems, type MenuService } from '@cloudbeaver/core-view';
import { MENU_APP_STATE } from '@cloudbeaver/plugin-top-app-bar';
import type { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

import { ACTION_APP_HELP } from './actions/ACTION_APP_HELP.js';

const SkipNavShortcutsLink = importLazyComponent(() => import('./SkipNavShortcutsLink.js').then(m => m.SkipNavShortcutsLink));
const ShortcutsDialog = importLazyComponent(() => import('./Shortcuts/ShortcutsDialog.js').then(m => m.ShortcutsDialog));
const WelcomeDocs = importLazyComponent(() => import('./WelcomeDocs.js').then(m => m.WelcomeDocs));

export class PluginBootstrap extends Bootstrap {
  private errorNotification: INotification<any> | null;
  private readonly onStorageOrRouteChanged = this.displayErrorMessage.bind(this);
  constructor(
    private readonly menuService: MenuService,
    private readonly screenService: ScreenService,
    private readonly actionService: ActionService,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly localStorageSaveService: LocalStorageSaveService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly skipNavService: SkipNavService,
  ) {
    super();
    this.errorNotification = null;
  }

  override async load(): Promise<void> {}

  override register(): void {
    this.navigationTabsService.welcomeContainer.add(WelcomeDocs, undefined);
    this.addTopAppMenuItems();
    this.localStorageSaveService.onStorageChange.addHandler(this.onStorageOrRouteChanged);
    this.screenService.routeChange.addPostHandler(this.onStorageOrRouteChanged);
    this.skipNavService.extraLinks.add(SkipNavShortcutsLink);
  }

  releaseListeners(): void {
    this.localStorageSaveService.onStorageChange.removeHandler(this.onStorageOrRouteChanged);
    this.screenService.routeChange.removePostHandler(this.onStorageOrRouteChanged);
    this.errorNotification?.close(false);
    this.errorNotification = null;
  }

  private displayErrorMessage(): void {
    if (this.errorNotification) {
      return;
    }

    if (this.screenService.isActive(AppScreenService.screenName) && this.localStorageSaveService.storage === 'session') {
      this.errorNotification = this.notificationService.customNotification(
        () => ActionSnackbar,
        {
          actionText: 'plugin_help_multi_tab_support_load_settings',
          onAction: () => {
            this.localStorageSaveService.updateStorage('local');
            this.errorNotification?.close(false);
          },
        },
        {
          type: ENotificationType.Error,
          title: 'plugin_help_multi_tab_support_title',
          message: 'plugin_help_multi_tab_support_description',
          onClose: () => {
            this.errorNotification = null;
          },
        },
      );
    }
  }

  private addTopAppMenuItems() {
    this.menuService.addCreator({
      menus: [MENU_APP_STATE],
      getItems: (context, items) => [...items, ACTION_APP_HELP],
      orderItems: (context, items) => {
        const extracted = menuExtractItems(items, [ACTION_APP_HELP]);

        items.splice(items.length - 1, 0, ...extracted);

        return items;
      },
    });

    this.actionService.addHandler({
      id: 'app-help',
      actions: [ACTION_APP_HELP],
      handler: async (context, action) => {
        switch (action) {
          case ACTION_APP_HELP: {
            await this.commonDialogService.open(ShortcutsDialog, undefined);
            break;
          }
        }
      },
    });
  }
}
