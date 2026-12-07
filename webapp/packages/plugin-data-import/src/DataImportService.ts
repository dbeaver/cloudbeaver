/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ProcessSnackbar } from '@cloudbeaver/core-blocks';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { AsyncTaskInfoService, EAdminPermission, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { DataTransferImportSettings } from '@cloudbeaver/core-sdk';
import { getProgressPercent } from '@cloudbeaver/core-utils';

import { DataImportSettingsService } from './DataImportSettingsService.js';
import { uploadImportResults } from './Tasks/uploadImportResults.js';

@injectable(() => [DataImportSettingsService, NotificationService, AsyncTaskInfoService, SessionPermissionsResource, EffectCompatibilityBootstrap])
export class DataImportService {
  get disabled(): boolean {
    if (this.sessionPermissionsResource.has(EAdminPermission.admin)) {
      return false;
    }

    return this.dataImportSettingsService.disabled;
  }

  constructor(
    private readonly dataImportSettingsService: DataImportSettingsService,
    private readonly notificationService: NotificationService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  async importData(
    connectionKey: IConnectionInfoParams,
    contextId: string,
    resultsId: string,
    processorId: string,
    file: File,
    settings?: DataTransferImportSettings,
    processorProperties?: Record<string, string | null>,
  ): Promise<boolean> {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return false;
    }

    const abortController = new AbortController();
    let cancelImplementation: (() => void | Promise<void>) | null;
    let isCancelled = false;
    let attachedTask: ReturnType<AsyncTaskInfoService['attach']> | undefined;

    function cancel() {
      if (!cancelImplementation || !session?.active) {
        return;
      }

      cancelImplementation();
      isCancelled = true;
    }

    const { controller, notification } = this.notificationService.processNotification(
      () => ProcessSnackbar,
      {
        onCancel: cancel,
      },
      { title: 'plugin_data_import_process_title', message: file.name, onClose: cancel },
    );

    try {
      cancelImplementation = () => abortController.abort();

      const taskId = await uploadImportResults(
        session,
        {
          contextId,
          connectionId: connectionKey.connectionId,
          projectId: connectionKey.projectId,
          resultsId,
          parameters: { processorId, settings, processorProperties },
        },
        file,
        event => {
          if (isCancelled) {
            return;
          }

          if (event.total !== undefined) {
            const percentCompleted = getProgressPercent(event.loaded, event.total);

            if (notification.message) {
              controller.setMessage(`${percentCompleted}%\n${notification.message}`);
            }
          }
        },
        abortController.signal,
      );

      if (!session.active) {
        notification.close(false);
        return false;
      }

      const task = this.asyncTaskInfoService.attach(session, taskId);
      attachedTask = task;

      cancelImplementation = () => this.asyncTaskInfoService.cancel(task.id);
      controller.setMessage('plugin_data_import_process_file_processing_step_message');
      await this.asyncTaskInfoService.run(task);

      if (!session.active) {
        notification.close(false);
        return false;
      }

      controller.resolve('plugin_data_import_process_success');

      return true;
    } catch (exception: any) {
      if (session.active) {
        controller.reject(exception, 'plugin_data_import_process_fail');
      } else {
        notification.close(false);
      }

      return false;
    } finally {
      cancelImplementation = null;

      if (attachedTask && !attachedTask.pending) {
        try {
          await this.asyncTaskInfoService.remove(attachedTask.id);
        } catch (error) {
          console.warn('Failed to clean up the data import task', error);
        }
      }
    }
  }
}
