/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ENotificationType, INotification } from '@cloudbeaver/core-events';

export interface IExportNotificationSource {
  readonly id: string;
  readonly session: string;
}

export type IExportNotification = INotification<{ source: IExportNotificationSource }>;

export interface IExportNotificationStatus {
  title: string;
  status: ENotificationType;
  message?: string;
}
