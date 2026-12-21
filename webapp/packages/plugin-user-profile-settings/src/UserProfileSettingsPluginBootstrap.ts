/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { UserSettingsService } from '@cloudbeaver/core-settings-user';
import { ACTION_SETTINGS, ActionService, MenuService } from '@cloudbeaver/core-view';
import { TOP_NAV_BAR_SETTINGS_MENU } from '@cloudbeaver/plugin-settings-menu';
import { UserProfileOptionsPanelService, UserProfileTabsService } from '@cloudbeaver/plugin-user-profile';

const UserProfileSettings = importLazyComponent(() => import('./UserProfileSettings.js').then(module => module.UserProfileSettings));

const SETTINGS_TAB_ID = 'settings';

@injectable(() => [UserProfileTabsService, MenuService, ActionService, UserProfileOptionsPanelService, UserSettingsService, CommonDialogService])
export class UserProfileSettingsPluginBootstrap extends Bootstrap {
  constructor(
    private readonly userProfileTabsService: UserProfileTabsService,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly userProfileOptionsPanelService: UserProfileOptionsPanelService,
    private readonly userSettingsService: UserSettingsService,
    private readonly commonDialogService: CommonDialogService,
  ) {
    super();
  }

  override register(): void {
    this.userProfileOptionsPanelService.onSessionReset.addHandler(this.resetSettings);
    this.userProfileOptionsPanelService.onClose.addHandler(this.confirmDiscardChanges);
    this.userProfileTabsService.onBeforeTabChange.addHandler(this.confirmDiscardChanges);

    this.userProfileTabsService.tabContainer.add({
      key: SETTINGS_TAB_ID,
      name: 'plugin_user_profile_settings_tab_label',
      icon: '/icons/core_blocks_sliders.svg',
      order: 3,
      panel: () => UserProfileSettings,
    });

    this.menuService.addCreator({
      menus: [TOP_NAV_BAR_SETTINGS_MENU],
      getItems(context, items) {
        return [...items, ACTION_SETTINGS];
      },
    });

    this.actionService.addHandler({
      id: 'settings',
      menus: [TOP_NAV_BAR_SETTINGS_MENU],
      actions: [ACTION_SETTINGS],
      getActionInfo(context, action) {
        return {
          ...action,
          icon: undefined,
          label: 'plugin_user_profile_settings_tab_label',
          tooltip: 'plugin_user_profile_settings_action_description',
        };
      },
      handler: async () => {
        await this.userProfileTabsService.open(SETTINGS_TAB_ID);
      },
    });
  }

  protected override dispose(): void {
    this.userProfileOptionsPanelService.onSessionReset.removeHandler(this.resetSettings);
    this.userProfileOptionsPanelService.onClose.removeHandler(this.confirmDiscardChanges);
    this.userProfileTabsService.onBeforeTabChange.removeHandler(this.confirmDiscardChanges);
  }

  private readonly resetSettings = () => this.userSettingsService.resetChanges();

  private readonly confirmDiscardChanges = async (_: unknown, contexts: IExecutionContextProvider<any>): Promise<void> => {
    if (!this.userSettingsService.isEdited()) {
      return;
    }

    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    if (status === DialogueStateResult.Rejected) {
      ExecutorInterrupter.interrupt(contexts);
      return;
    }

    this.userSettingsService.resetChanges();
  };
}
