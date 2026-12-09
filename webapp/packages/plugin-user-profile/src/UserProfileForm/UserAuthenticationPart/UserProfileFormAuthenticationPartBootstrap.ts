/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';

import { userProfileContext } from '../../userProfileContext.js';
import type { UserProfileTabsService } from '../../UserProfileTabsService.js';
import type { UserProfileOptionsPanelService } from '../../UserProfileOptionsPanelService.js';
import type { UserProfileFormAuthenticationService } from './UserProfileFormAuthenticationService.js';

const ChangePassword = importLazyComponent(() => import('./ChangePassword.js').then(m => m.ChangePassword));

export class UserProfileFormAuthenticationPartBootstrap extends Bootstrap {
  private readonly onPanelClosing = this.closeHandler.bind(this);
  private readonly onTabChanging = this.tabChangeHandler.bind(this);

  constructor(
    private readonly userProfileTabsService: UserProfileTabsService,
    private readonly userInfoResource: UserInfoResource,
    private readonly userProfileOptionsPanelService: UserProfileOptionsPanelService,
    private readonly userProfileFormAuthenticationService: UserProfileFormAuthenticationService,
    private readonly commonDialogService: CommonDialogService,
  ) {
    super();
  }

  override register(): void {
    this.userProfileOptionsPanelService.onClose.addHandler(this.onPanelClosing);
    this.userProfileTabsService.onBeforeTabChange.addHandler(this.onTabChanging);

    this.userProfileTabsService.tabContainer.add({
      key: 'authentication',
      name: 'ui_authentication',
      icon: '/icons/core_blocks_key.svg',
      order: 4,
      isHidden: () => this.userInfoResource.isAnonymous(),
      panel: () => ChangePassword,
    });
  }

  releaseListeners(): void {
    this.userProfileOptionsPanelService.onClose.removeHandler(this.onPanelClosing);
    this.userProfileTabsService.onBeforeTabChange.removeHandler(this.onTabChanging);
  }

  private async closeHandler(_: unknown, contexts: IExecutionContextProvider<any>): Promise<void> {
    const context = contexts.getContext(userProfileContext);

    if (context.force) {
      this.userProfileFormAuthenticationService.reset();
      return;
    }

    await this.confirmDiscardChanges(contexts);
  }

  private async tabChangeHandler(_: string, contexts: IExecutionContextProvider<string>): Promise<void> {
    await this.confirmDiscardChanges(contexts);
  }

  private async confirmDiscardChanges(contexts: IExecutionContextProvider<any>): Promise<void> {
    if (!this.userProfileFormAuthenticationService.isEdited()) {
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

    this.userProfileFormAuthenticationService.reset();
  }
}
