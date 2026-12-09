/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';

export class UserLoadingErrorDialogBootstrap extends Bootstrap {
  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
  ) {
    super();
    this.handleException = this.handleException.bind(this);
    userInfoResource.onException.addHandler(this.handleException);
  }

  private async handleException(exception: Error) {
    this.notificationService.logException(exception, 'plugin_authentication_user_loading_error');
    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: 'plugin_authentication_loading_error_dialog_title',
      message: 'plugin_authentication_loading_error_dialog_message',
    });

    if (status === DialogueStateResult.Resolved) {
      await this.userInfoResource.logout();
    }
  }

  releaseListeners(): void {
    this.userInfoResource.onException.removeHandler(this.handleException);
  }
}
