/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, type ConfirmationDialogResult } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult, type DialogResult } from '@cloudbeaver/core-dialogs';
import { executorHandlerFilter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import {
  AsyncTaskInfoService,
  ClientEventId,
  ServerEventId,
  type IBaseAsyncTaskEvent,
  AsyncTaskInfoEventHandler,
  AsyncTask,
  taskEventAdmissionContext,
} from '@cloudbeaver/core-root';
import type { WsSessionTaskConfirmationEvent, WsSessionTaskQueryConfirmationRequestEvent } from '@cloudbeaver/core-sdk';

@injectable(() => [AsyncTaskInfoService, CommonDialogService, AsyncTaskInfoEventHandler])
export class SqlQueryAsyncTaskConfirmationBootstrap extends Bootstrap {
  private pendingConfirmations: Map<string, Promise<DialogResult<ConfirmationDialogResult>>> = new Map();
  private readonly confirmationHandler = executorHandlerFilter<IBaseAsyncTaskEvent>(
    event => event.id === ServerEventId.CbSessionTaskQueryConfirmationRequest,
    (event, context) => this.handleEvent(event, context),
  );
  constructor(
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly commonDialogService: CommonDialogService,
    private readonly asyncTaskInfoEventHandler: AsyncTaskInfoEventHandler,
  ) {
    super();
    this.pendingConfirmations = new Map();
    this.handleTaskUpdated = this.handleTaskUpdated.bind(this);
    this.asyncTaskInfoService.onTaskUpdated.addHandler(this.handleTaskUpdated);
    asyncTaskInfoService.onExecuteEvent.addHandler(this.confirmationHandler);
  }

  private async handleEvent(event: IBaseAsyncTaskEvent, context: IExecutionContextProvider<IBaseAsyncTaskEvent>) {
    const admission = context.getContext(taskEventAdmissionContext);

    if (!admission?.isCurrent()) {
      return;
    }

    const confirmationEvent = event as WsSessionTaskQueryConfirmationRequestEvent;
    const reply = (confirmed: boolean, skipConfirmations: boolean) =>
      this.asyncTaskInfoEventHandler.emitReply<WsSessionTaskConfirmationEvent>(
        {
          id: ClientEventId.CbClientSessionTaskConfirmation,
          taskId: confirmationEvent.taskId,
          confirmed,
          skipConfirmations,
        },
        admission.isCurrent,
      );

    let render: typeof import('./renderQueryForConfirmation.js').renderQueryForConfirmation;

    try {
      ({ renderQueryForConfirmation: render } = await import('./renderQueryForConfirmation.js'));
    } catch (cause) {
      reply(false, false);
      throw cause;
    }

    if (!admission.isCurrent()) {
      return;
    }

    const dialogPromise = this.commonDialogService.open(ConfirmationDialog, {
      title: confirmationEvent.title,
      message: confirmationEvent.message,
      icon: '/icons/preload/warning_icon_sm.svg',
      showSkipConfirmations: true,
      size: 'large',
      children: () => render(confirmationEvent.query),
    });

    this.pendingConfirmations.set(admission.task.id, dialogPromise);
    const reject = () => this.commonDialogService.rejectDialog(dialogPromise);
    admission.signal.addEventListener('abort', reject, { once: true });

    try {
      if (!admission.isCurrent()) {
        reject();
      }

      const { status, result } = await dialogPromise;

      reply(status === DialogueStateResult.Resolved, result?.skipConfirmations || false);
    } finally {
      admission.signal.removeEventListener('abort', reject);

      if (this.pendingConfirmations.get(admission.task.id) === dialogPromise) {
        this.pendingConfirmations.delete(admission.task.id);
      }
    }
  }

  private handleTaskUpdated(task: AsyncTask) {
    if (!task.info?.running && task.info?.id) {
      const confirmationPromise = this.pendingConfirmations.get(task.id);

      if (!confirmationPromise) {
        return;
      }

      this.commonDialogService.rejectDialog(confirmationPromise);
    }
  }

  protected override dispose(): Promise<void> | void {
    this.asyncTaskInfoService.onTaskUpdated.removeHandler(this.handleTaskUpdated);
    this.asyncTaskInfoService.onExecuteEvent.removeHandler(this.confirmationHandler);
  }
}
