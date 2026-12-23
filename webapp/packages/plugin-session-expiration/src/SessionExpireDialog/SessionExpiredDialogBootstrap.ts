/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent, ActionSnackbar } from '@cloudbeaver/core-blocks';
import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ENotificationType, NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { RouterService } from '@cloudbeaver/core-routing';

const SessionExpiredDialog = importLazyComponent(() => import('./SessionExpiredDialog.js').then(m => m.SessionExpiredDialog));

export class SessionExpiredDialogBootstrap extends Bootstrap {
  private readonly routerService = inject(RouterService);
  private readonly notificationService = inject(NotificationService);
  private readonly commonDialogService = inject(CommonDialogService);
  private readonly sessionExpireService = inject(SessionExpireService);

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
