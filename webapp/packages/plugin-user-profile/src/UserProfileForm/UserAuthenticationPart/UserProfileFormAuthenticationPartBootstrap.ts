/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { createElement } from 'react';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';

import { userProfileContext } from '../../userProfileContext.js';
import { UserProfileTabsService } from '../../UserProfileTabsService.js';
import { UserProfileOptionsPanelService } from '../../UserProfileOptionsPanelService.js';
import { UserProfileFormAuthenticationService } from './UserProfileFormAuthenticationService.js';

const ChangePassword = importLazyComponent(() => import('./ChangePassword.js').then(m => m.ChangePassword));

@injectable(() => [
  UserProfileTabsService,
  UserInfoResource,
  UserProfileOptionsPanelService,
  UserProfileFormAuthenticationService,
  CommonDialogService,
])
export class UserProfileFormAuthenticationPartBootstrap extends Bootstrap {
  private readonly pending = new Set<() => void>();
  private revision = 0;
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
    const renderPassword = () => createElement(ChangePassword, { draft: this.userProfileFormAuthenticationService });
    this.userProfileOptionsPanelService.onSessionReset.addHandler(this.cancelPending);
    this.userProfileOptionsPanelService.onClose.addHandler(this.closeHandler);
    this.userProfileTabsService.onBeforeTabChange.addHandler(this.tabChangeHandler);

    this.userProfileTabsService.tabContainer.add({
      key: 'authentication',
      name: 'ui_authentication',
      icon: '/icons/core_blocks_key.svg',
      order: 4,
      isHidden: () => this.userInfoResource.isAnonymous(),
      panel: () => renderPassword,
    });
  }

  protected override dispose(): void {
    this.userProfileOptionsPanelService.onSessionReset.removeHandler(this.cancelPending);
    this.cancelPending();
    this.userProfileOptionsPanelService.onClose.removeHandler(this.closeHandler);
    this.userProfileTabsService.onBeforeTabChange.removeHandler(this.tabChangeHandler);
    this.userProfileFormAuthenticationService.reset();
  }

  private readonly cancelPending = (): void => {
    this.revision++;

    for (const dismiss of this.pending) {
      dismiss();
    }

    this.pending.clear();
  };

  private readonly closeHandler = async (phase: 'before' | 'after', contexts: IExecutionContextProvider<any>): Promise<void> => {
    if (phase === 'after') {
      this.cancelPending();
      this.userProfileFormAuthenticationService.reset();

      return;
    }

    const context = contexts.getContext(userProfileContext);

    if (context.force) {
      this.cancelPending();
      this.userProfileFormAuthenticationService.reset();

      return;
    }

    await this.confirmDiscardChanges(contexts, false);
  };

  private readonly tabChangeHandler = async (_: string, contexts: IExecutionContextProvider<string>): Promise<void> => {
    await this.confirmDiscardChanges(contexts, true);
  };

  private async confirmDiscardChanges(contexts: IExecutionContextProvider<any>, resetOnConfirm: boolean): Promise<void> {
    if (!this.userProfileFormAuthenticationService.isEdited()) {
      return;
    }

    const revision = this.revision;
    const dialog = this.commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    const dismiss = () => this.commonDialogService.rejectDialog(dialog);
    this.pending.add(dismiss);

    if (revision !== this.revision) {
      dismiss();
    }

    const { status } = await dialog.finally(() => this.pending.delete(dismiss));

    if (revision !== this.revision || status === DialogueStateResult.Rejected) {
      ExecutorInterrupter.interrupt(contexts);
      return;
    }

    if (resetOnConfirm) {
      this.userProfileFormAuthenticationService.reset();
    }
  }
}
