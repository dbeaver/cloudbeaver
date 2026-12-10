/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ActionSnackbar } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ENotificationType, NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { RouterService } from '@cloudbeaver/core-routing';

import { SessionExpiredDialog } from './SessionExpiredDialog.js';

export class SessionExpiredDialogBootstrap extends Bootstrap {
  static readonly inject = [
    RouterService,
    NotificationService,
    CommonDialogService,
    SessionExpireService,
  ] as const;

  constructor(
    private readonly routerService: RouterService,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void {
    this.sessionExpireService.onSessionExpire.addPostHandler(this.handleSessionExpired.bind(this));
  }

  private async handleSessionExpired(): Promise<void> {
    const { status } = await this.commonDialogService.open(SessionExpiredDialog, null);

    if (status === DialogueStateResult.Rejected) {
      this.notificationService.customNotification(
        () => ActionSnackbar,
        {
          actionText: 'ui_processing_reload',
          onAction: () => this.routerService.reload(),
        },
        { title: 'app_root_session_expired_title', persistent: true, type: ENotificationType.Error },
      );
    }
  }
}
