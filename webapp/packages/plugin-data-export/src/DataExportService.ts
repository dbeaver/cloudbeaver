/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import type { DataTransferParameters } from '@cloudbeaver/core-sdk';

import { DataExportProcessService } from './DataExportProcessService.js';
import type { IExportContext } from './IExportContext.js';

const ExportNotification = importLazyComponent(() => import('./ExportNotification/ExportNotification.js').then(m => m.ExportNotification));

@injectable(() => [NotificationService, DataExportProcessService])
export class DataExportService {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly dataExportProcessService: DataExportProcessService,
  ) {}

  async cancel(exportId: string): Promise<void> {
    await this.dataExportProcessService.cancel(exportId);
  }

  download(exportId: string): void {
    this.dataExportProcessService.download(exportId);
  }

  async exportData(context: IExportContext, parameters: DataTransferParameters): Promise<string> {
    const taskId = await this.dataExportProcessService.exportData(context, parameters);

    this.notificationService.customNotification(() => ExportNotification, { source: taskId });

    return taskId;
  }
}
