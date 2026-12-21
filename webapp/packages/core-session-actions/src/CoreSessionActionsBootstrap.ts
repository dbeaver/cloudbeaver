/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import { WindowsService } from '@cloudbeaver/core-routing';
import { CbServerEventId, type WsOpenUrlEvent } from '@cloudbeaver/core-sdk';

import { SessionActionsEventHandler } from './SessionActionsEventHandler.js';

@injectable(() => [SessionActionsEventHandler, NotificationService, CommonDialogService, WindowsService, EffectCompatibilityBootstrap])
export class CoreSessionActionsBootstrap extends Bootstrap {
  private release?: () => void;

  constructor(
    private readonly sessionActionsEventHandler: SessionActionsEventHandler,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly windowsService: WindowsService,
    private readonly runtime: EffectCompatibilityBootstrap,
  ) {
    super();
  }

  override load(): void {
    this.release ??= retainSessionTopic(this.runtime.application, isCurrent => {
      const pending = new Set<() => void>();
      const stop = this.sessionActionsEventHandler.onEvent(CbServerEventId.CbOpenUrl, event =>
        isCurrent() ? this.handleOpenUrlEvent(event, isCurrent, pending) : undefined,
      );

      const release = this.sessionActionsEventHandler.acquireDemand();

      return () => {
        stop();
        release();

        for (const dismiss of pending) {
          dismiss();
        }

        pending.clear();
      };
    });
  }

  protected override dispose(): void {
    this.release?.();
  }

  private async handleOpenUrlEvent(event: WsOpenUrlEvent, isCurrent: () => boolean, pending: Set<() => void>): Promise<void> {
    const { url, timestamp, actionId } = event;

    try {
      const { renderUrlConfirmationDetails } = await import('./UrlConfirmationDetails.js');

      if (!isCurrent()) {
        return;
      }

      const dialog = this.commonDialogService.open(ConfirmationDialog, {
        title: 'core_session_actions_open_url_title',
        message: 'core_session_actions_open_url_message',
        icon: '/icons/preload/info_icon_sm.svg',
        size: 'medium',
        confirmActionText: 'core_session_actions_open_url_button',
        children: () => renderUrlConfirmationDetails(url),
      });

      const dismiss = () => this.commonDialogService.rejectDialog(dialog);
      pending.add(dismiss);

      if (!isCurrent()) {
        dismiss();
      }

      const { status } = await dialog.finally(() => pending.delete(dismiss));

      if (!isCurrent()) {
        return;
      }

      if (status === DialogueStateResult.Resolved) {
        const popup = this.windowsService.open(`external-url-${timestamp}`, {
          url,
        });

        if (!popup) {
          this.notificationService.logError({
            title: 'core_session_actions_popup_blocked',
          });

          this.sessionActionsEventHandler.cancelAuth(actionId, isCurrent);

          return;
        }
      }

      if (status === DialogueStateResult.Rejected) {
        this.sessionActionsEventHandler.cancelAuth(actionId, isCurrent);
      }
    } catch (exception: any) {
      if (isCurrent()) {
        this.notificationService.logException(exception, 'core_session_actions_open_url_error');
      }
    }
  }
}
