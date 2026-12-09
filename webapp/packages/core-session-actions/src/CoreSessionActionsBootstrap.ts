/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { CommonDialogs, type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { type SessionResource, SessionStateResource } from '@cloudbeaver/core-root';
import { ApplicationWindows, type WindowsService } from '@cloudbeaver/core-routing';
import { CbServerEventId, type WsOpenUrlEvent } from '@cloudbeaver/core-sdk';

import { type SessionActionsEventHandler, SessionUrlActionEvents } from './SessionActionsEventHandler.js';
import { renderUrlConfirmationDetails } from './UrlConfirmationDetails.js';

export class CoreSessionActionsBootstrap extends Bootstrap {
  static readonly acquire = Effect.gen(function* acquireSessionUrlActions() {
    const events = yield* SessionUrlActionEvents;
    const notifications = yield* Notifications;
    const dialogs = yield* CommonDialogs;
    const windows = yield* ApplicationWindows;
    const session = yield* SessionStateResource;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeCoreSessionActionsBootstrap() {
          const handler = yield* events;
          const notificationService = yield* notifications.service;

          return new CoreSessionActionsBootstrap(handler, notificationService, dialogs, windows, session);
        }),
        bootstrap => Effect.sync(() => bootstrap.releaseListener()),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly unsubscribe: () => void;
  private released = false;

  constructor(
    private readonly sessionActionsEventHandler: SessionActionsEventHandler,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly windowsService: WindowsService,
    private readonly sessionResource: SessionResource,
  ) {
    super();

    this.unsubscribe = this.sessionActionsEventHandler.onEvent(
      CbServerEventId.CbOpenUrl,
      this.handleOpenUrlEvent.bind(this),
      undefined,
      this.sessionResource,
    );
  }

  private releaseListener(): void {
    this.released = true;
    this.unsubscribe();
  }

  private async handleOpenUrlEvent(event: WsOpenUrlEvent): Promise<void> {
    const { url, timestamp, actionId } = event;

    try {
      const { status } = await this.commonDialogService.open(ConfirmationDialog, {
        title: 'core_session_actions_open_url_title',
        message: 'core_session_actions_open_url_message',
        icon: '/icons/preload/info_icon_sm.svg',
        size: 'medium',
        confirmActionText: 'core_session_actions_open_url_button',
        children: () => renderUrlConfirmationDetails(url),
      });

      if (this.released) {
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

          this.sessionActionsEventHandler.cancelAuth(actionId);

          return;
        }
      }

      if (status === DialogueStateResult.Rejected) {
        this.sessionActionsEventHandler.cancelAuth(actionId);
      }
    } catch (exception: any) {
      if (!this.released) {
        this.notificationService.logException(exception, 'core_session_actions_open_url_error');
      }
    }
  }
}

export class SessionUrlActions extends Context.Service<SessionUrlActions, Effect.Effect<CoreSessionActionsBootstrap>>()(
  '@cloudbeaver/core-session-actions/SessionUrlActions',
) {
  static readonly layer = Layer.effect(SessionUrlActions, CoreSessionActionsBootstrap.acquire);
}
