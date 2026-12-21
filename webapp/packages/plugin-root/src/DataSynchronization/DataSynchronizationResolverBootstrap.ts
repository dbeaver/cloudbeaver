/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ENotificationType, type INotification, NotificationService } from '@cloudbeaver/core-events';
import { DataSynchronizationService, ServerConfigResource } from '@cloudbeaver/core-root';

import { importLazyComponent } from '@cloudbeaver/core-blocks';

const DataSynchronizationNotification = importLazyComponent(() =>
  import('./DataSynchronizationNotification.js').then(m => m.DataSynchronizationNotification),
);

@injectable(() => [NotificationService, ServerConfigResource, DataSynchronizationService])
export class DataSynchronizationResolverBootstrap extends Bootstrap {
  private activeNotification: Pick<INotification, 'close'> | null;
  private detach?: () => void;

  constructor(
    private readonly notificationService: NotificationService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly dataSynchronizationService: DataSynchronizationService,
  ) {
    super();
    this.activeNotification = null;
  }

  private readonly listener = this.handleNetworkStateChange.bind(this);
  protected override dispose(): void {
    this.dataSynchronizationService.onSynchronizationRequest.removeHandler(this.listener);
    this.detach?.();
    this.detach = undefined;
    this.activeNotification?.close(true);
    this.dataSynchronizationService.resolveAll(false);
    this.activeNotification = null;
  }
  override register(): void {
    this.dataSynchronizationService.onSynchronizationRequest.addHandler(this.listener);
    this.detach = this.dataSynchronizationService.subscribe(() => {
      if (!this.dataSynchronizationService.getSnapshot().length) {
        this.activeNotification?.close(false);
      }
    });
  }

  private handleNetworkStateChange(): void {
    if (this.activeNotification || this.serverConfigResource.configurationMode) {
      return;
    }

    const queue = this.dataSynchronizationService;
    const apply = () => {
      if (this.activeNotification === notification) {
        queue.resolveAll(true);
      }
    };

    const notification: Pick<INotification, 'close'> = this.notificationService.customNotification(
      () => DataSynchronizationNotification,
      { source: { subscribe: queue.subscribe, getSnapshot: queue.getSnapshot, apply } },
      {
        title: 'plugin_root_data_sync_title',
        message: 'plugin_root_data_sync_message',
        type: ENotificationType.Info,
        onClose: () => {
          if (this.activeNotification !== notification) {
            return;
          }

          this.activeNotification = null;
          queue.resolveAll(false);
        },
      },
    );

    this.activeNotification = notification;
  }
}
