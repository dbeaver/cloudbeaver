/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ActionSnackbar } from '@cloudbeaver/core-blocks';
import { type CommonDialogService, type DialogComponent, type DialogResult, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ENotificationType, type NotificationService } from '@cloudbeaver/core-events';
import type { SessionExpireService } from '@cloudbeaver/core-root';

export function registerSessionExpiredDialog(
  sessionExpireService: Pick<SessionExpireService, 'onSessionExpire'>,
  commonDialogService: Pick<CommonDialogService, 'open' | 'rejectDialog'>,
  notificationService: Pick<NotificationService, 'customNotification'>,
  dialog: DialogComponent<null, null>,
  reload: () => void,
  isApplicationCurrent: () => boolean = () => true,
): () => void {
  const executor = sessionExpireService.onSessionExpire;
  const pending = new Set<Promise<DialogResult<null>>>();
  let active = true;
  const isCurrent = () => active && isApplicationCurrent();
  const onExpire = async () => {
    if (!isCurrent()) {
      return;
    }

    const request = commonDialogService.open(dialog, null);
    pending.add(request);

    try {
      const { status } = await request;

      if (isCurrent() && status === DialogueStateResult.Rejected) {
        notificationService.customNotification(
          () => ActionSnackbar,
          {
            actionText: 'ui_processing_reload',
            onAction: reload,
          },
          { title: 'app_root_session_expired_title', persistent: true, type: ENotificationType.Error },
        );
      }
    } finally {
      pending.delete(request);
    }
  };

  executor.addPostHandler(onExpire);

  return () => {
    if (!active) {
      return;
    }

    active = false;
    executor.removePostHandler(onExpire);

    for (const request of pending) {
      commonDialogService.rejectDialog(request);
    }

    pending.clear();
  };
}
