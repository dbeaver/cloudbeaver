/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IUpdateData, ServiceWorkerService } from '@cloudbeaver/core-browser';
import { displayUpdateStatus, type IPreloadService } from '@cloudbeaver/core-di';

export class PluginBrowserPreloadingBootstrap implements IPreloadService {
  constructor(private readonly serviceWorkerService: ServiceWorkerService) {}

  register(): void {
    this.serviceWorkerService.onUpdate.addHandler(this.onUpdate);
  }

  releaseListeners(): void {
    this.serviceWorkerService.onUpdate.removeHandler(this.onUpdate);
  }

  private readonly onUpdate = ({ type, progress }: IUpdateData) => {
    progress = progress || 0;

    switch (type) {
      case 'installing':
        displayUpdateStatus(progress, 'Installing...');
        break;
      case 'updating':
        displayUpdateStatus(progress, 'Updating...');
        break;
      case 'finished':
        break;
    }
  };
}
