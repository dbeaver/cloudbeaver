/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { CommonDialogs, type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { executorHandlerFilter, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';

import type { IRequestEventData } from './DatabaseDataModel/IDatabaseDataModel.js';
import { DatabaseDataSourceOperation } from './DatabaseDataModel/IDatabaseDataSource.js';
import { TableViewerStorage, type TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';
import { IDatabaseDataEditAction } from './DatabaseDataModel/Actions/IDatabaseDataEditAction.js';

export class DataViewerDataChangeConfirmationService {
  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly notificationService: NotificationService,
  ) {
    this.checkUnsavedData = this.checkUnsavedData.bind(this);
  }

  // TODO: should be automatically called when the model is created, we can add executor to TableViewerStorageService for that
  trackTableDataUpdate(modelId: string) {
    const model = this.tableViewerStorageService.get(modelId);

    if (model && !model.onRequest.hasHandler(this.checkUnsavedData)) {
      model.onRequest.addHandler(executorHandlerFilter(({ operation }) => operation === DatabaseDataSourceOperation.Request, this.checkUnsavedData));
    }
  }

  private async checkUnsavedData({ stage, model }: IRequestEventData, contexts: IExecutionContextProvider<IRequestEventData>) {
    if (stage === 'request') {
      const confirmationContext = contexts.getContext(SaveConfirmedContext);

      if (confirmationContext.confirmed === false) {
        return;
      }

      const results = model.source.getResults();

      try {
        for (let resultIndex = 0; resultIndex < results.length; resultIndex++) {
          const editor = model.source.getAction(resultIndex, IDatabaseDataEditAction);

          if (editor?.isEdited() && !model.isDisabled(resultIndex)) {
            if (confirmationContext.confirmed) {
              await model.save();
            } else {
              const { status, result } = await this.commonDialogService.open(ConfirmationDialog, {
                title: 'data_viewer_result_edited_title',
                subTitle: model.name || undefined,
                message: 'data_viewer_result_edited_message',
                confirmActionText: 'ui_yes',
                showExtraAction: true,
              });

              if (status === DialogueStateResult.Resolved) {
                await model.save();
              } else {
                if (result?.isExtraAction) {
                  editor.clear();
                } else {
                  ExecutorInterrupter.interrupt(contexts);
                }
              }
            }
          }
        }
      } catch (exception: any) {
        this.notificationService.logException(exception, 'data_viewer_data_save_error_title');
        throw exception;
      }
    }
  }
}

export class DataViewerChangeConfirmation extends Context.Service<
  DataViewerChangeConfirmation,
  { readonly service: Effect.Effect<DataViewerDataChangeConfirmationService> }
>()('@cloudbeaver/plugin-data-viewer/DataViewerChangeConfirmation') {
  static readonly layer = Layer.effect(
    DataViewerChangeConfirmation,
    Effect.gen(function* makeDataViewerChangeConfirmation() {
      const dialogs = yield* CommonDialogs;
      const storage = yield* TableViewerStorage;
      const notifications = yield* Notifications;
      const service = yield* Effect.cached(
        Effect.map(notifications.service, notificationService => new DataViewerDataChangeConfirmationService(dialogs, storage, notificationService)),
      );

      return DataViewerChangeConfirmation.of({ service });
    }),
  );
}

interface ISaveConfirmedContext {
  confirmed: boolean | null;
  setConfirmed: (state: boolean) => void;
}

function SaveConfirmedContext(): ISaveConfirmedContext {
  let confirmed = null as boolean | null;

  return {
    get confirmed() {
      return confirmed;
    },
    setConfirmed(state) {
      confirmed = state;
    },
  };
}
