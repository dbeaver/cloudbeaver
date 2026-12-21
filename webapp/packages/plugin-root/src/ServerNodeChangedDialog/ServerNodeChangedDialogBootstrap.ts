/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ActionSnackbar, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ENotificationType, NotificationService } from '@cloudbeaver/core-events';
import { ServerNodeService } from '@cloudbeaver/core-root';
import { RouterService } from '@cloudbeaver/core-routing';

const ServerNodeChangedDialog = importLazyComponent(() => import('./ServerNodeChangedDialog.js').then(m => m.ServerNodeChangedDialog));

@injectable(() => [RouterService, NotificationService, CommonDialogService, ServerNodeService])
export class ServerNodeChangedDialogBootstrap extends Bootstrap {
  constructor(
    private readonly routerService: RouterService,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly serverNodeService: ServerNodeService,
  ) {
    super();
  }

  private readonly listener = this.handleServerNodeChanged.bind(this);
  protected override dispose(): void {
    this.serverNodeService.onApplicationRunIdChange.removePostHandler(this.listener);
    this.retired = true;
  }
  override register(): void {
    this.serverNodeService.onApplicationRunIdChange.addPostHandler(this.listener);
  }

  private retired = false;
  private async handleServerNodeChanged(): Promise<void> {
    const reload = () => {
      if (!this.retired) {
        this.routerService.reload();
      }
    };

    const { status } = await this.commonDialogService.open(ServerNodeChangedDialog, { reload });

    if (!this.retired && status === DialogueStateResult.Rejected) {
      this.notificationService.customNotification(
        () => ActionSnackbar,
        {
          actionText: 'ui_processing_reload',
          onAction: reload,
        },
        {
          title: 'app_root_server_node_changed_title',
          message: 'app_root_server_node_changed_message',
          persistent: true,
          type: ENotificationType.Error,
        },
      );
    }
  }
}
