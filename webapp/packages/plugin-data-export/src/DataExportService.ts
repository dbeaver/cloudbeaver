/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { type NotificationComponent, NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DataTransferParameters } from '@cloudbeaver/core-sdk';
import { Effect } from 'effect';

import type { IExportNotificationSource } from './ExportNotification/IExportNotification.js';
import type { IExportContext } from './IExportContext.js';
import { cancelExport, downloadExport, startExportProcess } from './Tasks/exportProcesses.js';

@injectable(() => [NotificationService, EffectCompatibilityBootstrap])
export class DataExportService {
  private readonly sessionCleanup = new WeakMap<EffectSession, Promise<void>>();

  constructor(
    private readonly notificationService: NotificationService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  cancel(exportId: string): Promise<void> {
    const session = this.effects.application.current ?? null;

    return Effect.runPromise(Effect.sync(() => cancelExport(session, exportId)));
  }

  download(exportId: string): void {
    downloadExport(this.effects.application.current ?? null, exportId);
  }

  async exportData(context: IExportContext, parameters: DataTransferParameters): Promise<string> {
    const session = this.effects.application.current;

    if (!session?.active) {
      throw new Error('The data transfer session is no longer active');
    }

    const { exportNotificationComponent } = await import('./ExportNotification/ExportNotification.js');
    await this.registerCleanup(session, exportNotificationComponent);
    const taskId = await startExportProcess(session, context, parameters, (error, title) => this.notificationService.logException(error, title));

    if (session.active) {
      this.notificationService.customNotification(exportNotificationComponent, { source: { id: taskId, session: session.incarnation } });
    }

    return taskId;
  }

  private registerCleanup(session: EffectSession, component: () => NotificationComponent<{ source: IExportNotificationSource }>): Promise<void> {
    let cleanup = this.sessionCleanup.get(session);

    if (!cleanup) {
      cleanup = Effect.runPromise(
        session.activate(
          Effect.addFinalizer(() =>
            Effect.sync(() => {
              for (const notification of this.notificationService.notificationList.values) {
                if (
                  notification.customComponent === component &&
                  (notification.extraProps.source as IExportNotificationSource | undefined)?.session === session.incarnation
                ) {
                  notification.close(false);
                }
              }
            }),
          ),
        ),
      );

      this.sessionCleanup.set(session, cleanup);
    }

    return cleanup;
  }
}
