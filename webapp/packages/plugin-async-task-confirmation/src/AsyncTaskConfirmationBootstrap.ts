/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, type ConfirmationDialogResult } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult, type DialogResult } from '@cloudbeaver/core-dialogs';
import { executorHandlerFilter } from '@cloudbeaver/core-executor';
import { type AsyncTask, type AsyncTaskInfoEventHandler, type AsyncTaskInfoService, ClientEventId, ServerEventId, type IBaseAsyncTaskEvent } from '@cloudbeaver/core-root';
import type { WsSessionTaskConfirmationEvent, WsSessionTaskConfirmationRequestEvent } from '@cloudbeaver/core-sdk';

export class AsyncTaskConfirmationBootstrap extends Bootstrap {
  private readonly pendingConfirmations = new Map<string, Promise<DialogResult<ConfirmationDialogResult>>>();
  private readonly onTaskUpdated = this.handleTaskUpdated.bind(this);
  private readonly onConfirmationRequested = executorHandlerFilter<IBaseAsyncTaskEvent>(
    event => event.id === ServerEventId.CbSessionTaskConfirmationRequest,
    event => this.handleEvent(event),
  );
  constructor(
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
  ) {
    super();
    asyncTaskInfoService.onTaskUpdated.addHandler(this.onTaskUpdated);
    asyncTaskInfoService.onExecuteEvent.addHandler(this.onConfirmationRequested);
  }

  private async handleEvent(event: IBaseAsyncTaskEvent) {
    const confirmationEvent = event as WsSessionTaskConfirmationRequestEvent;
    const dialogPromise = this.commonDialogService.open(ConfirmationDialog, {
      title: confirmationEvent.title,
      message: confirmationEvent.message,
      icon: '/icons/preload/warning_icon_sm.svg',
      size: 'medium',
      showSkipConfirmations: true,
    });

    this.pendingConfirmations.set(confirmationEvent.taskId, dialogPromise);

    try {
      const { status, result } = await dialogPromise;

      this.asyncTaskInfoEventHandler.emit<WsSessionTaskConfirmationEvent>({
        id: ClientEventId.CbClientSessionTaskConfirmation,
        taskId: confirmationEvent.taskId,
        confirmed: status === DialogueStateResult.Resolved,
        skipConfirmations: result?.skipConfirmations || false,
      });
    } finally {
      this.pendingConfirmations.delete(confirmationEvent.taskId);
    }
  }

  private handleTaskUpdated(task: AsyncTask) {
    if (!task.info?.running && task.info?.id) {
      const confirmationPromise = this.pendingConfirmations.get(task.info.id);

      if (!confirmationPromise) {
        return;
      }

      this.commonDialogService.rejectDialog(confirmationPromise);
    }
  }

  releaseListeners(): void {
    this.asyncTaskInfoService.onTaskUpdated.removeHandler(this.onTaskUpdated);
    this.asyncTaskInfoService.onExecuteEvent.removeHandler(this.onConfirmationRequested);
  }
}
