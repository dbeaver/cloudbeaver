/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useTranslate } from '@cloudbeaver/core-blocks';
import { ENotificationType } from '@cloudbeaver/core-events';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { ServerErrorType, ServerInternalError } from '@cloudbeaver/core-sdk';
import { errorOf } from '@cloudbeaver/core-utils';
import { Atom } from 'effect/reactivity';

import { cancelExport, discardExport, downloadExport, exportDownloadUrl, exportProcesses } from '../Tasks/exportProcesses.js';
import type { ExportTaskState } from '../Tasks/ExportTask.js';
import type { IExportNotification, IExportNotificationStatus } from './IExportNotification.js';

const empty = Atom.make(undefined);
const processById = Atom.family((id: string) => Atom.map(exportProcesses, processes => processes.get(id)));

interface IExportNotificationView {
  readonly sourceName: string;
  readonly query?: string;
  readonly downloadUrl?: string;
  readonly cancelling: boolean;
  readonly status: IExportNotificationStatus;
  readonly error: Error | null;
  delete(): void;
  download(): void;
  cancel(): void;
}

export function useExportNotification(notification: IExportNotification): IExportNotificationView | null {
  const translate = useTranslate();
  const current = useEffectSession();
  const { id, session: incarnation } = notification.extraProps.source;
  const session = current?.active && current.incarnation === incarnation ? current : null;
  const process = useAtomValue(session ? processById(id) : empty);

  if (!process) {
    return null;
  }

  const { state } = process;
  const error = state.status === 'Failed' || state.status === 'Cancelled' ? state.error : null;

  return {
    sourceName: process.name || translate('data_transfer_exporting_sql'),
    query: process.query,
    downloadUrl: exportDownloadUrl(state),
    cancelling: state.status === 'Cancelling',
    status: notificationStatus(state, error),
    error,
    delete() {
      discardExport(session, id);
      notification.close(false);
    },
    download() {
      downloadExport(session, id);
      notification.close(false);
    },
    cancel() {
      cancelExport(session, id);
    },
  };
}

function notificationStatus(state: ExportTaskState, error: Error | null): IExportNotificationStatus {
  switch (state.status) {
    case 'Pending':
      return { title: 'data_transfer_notification_preparation', status: ENotificationType.Loading };
    case 'Cancelling':
      return { title: 'ui_processing_canceling', status: ENotificationType.Loading };
    case 'Ready':
      return { title: 'data_transfer_notification_ready', status: ENotificationType.Info };
    case 'Cancelled':
      return { title: 'data_transfer_notification_cancelled', status: ENotificationType.Info };
    case 'Failed': {
      const serverError = errorOf(error, ServerInternalError);

      if (serverError?.errorType === ServerErrorType.QUOTE_EXCEEDED) {
        return { title: 'app_root_quota_exceeded', status: ENotificationType.Info, message: serverError.message };
      }

      return { title: 'data_transfer_notification_error', status: ENotificationType.Error };
    }
  }
}
