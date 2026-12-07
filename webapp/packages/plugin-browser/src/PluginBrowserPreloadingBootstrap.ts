/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IUpdateData, ServiceWorkerService } from '@cloudbeaver/core-browser';
import { displayUpdateStatus, Disposable, type IPreloadService } from '@cloudbeaver/core-di';

export class PluginBrowserPreloadingBootstrap extends Disposable implements IPreloadService {
  readonly preloadId = browserUpdatePreloadId;
  private release?: () => void;
  private disposed = false;

  constructor(private readonly serviceWorkerService: ServiceWorkerService) {
    super();
  }

  register(signal?: AbortSignal): void {
    if (!this.disposed && !signal?.aborted) {
      this.release ??= bindBrowserUpdateStatus(this.serviceWorkerService, signal);
    }
  }

  override dispose(): void {
    this.disposed = true;
    this.release?.();
    this.release = undefined;
  }
}

export const browserUpdatePreloadId = '@cloudbeaver/plugin-browser/update-status';

export function bindBrowserUpdateStatus(worker: ServiceWorkerService, signal?: AbortSignal): () => void {
  let active = true;
  const onUpdate = ({ type, progress }: IUpdateData) => {
    if (!active || signal?.aborted) {
      return;
    }

    switch (type) {
      case 'installing':
        displayUpdateStatus(progress || 0, 'Installing...');
        break;
      case 'updating':
        displayUpdateStatus(progress || 0, 'Updating...');
        break;
      case 'finished':
        break;
    }
  };

  worker.onUpdate.addHandler(onUpdate);

  return () => {
    active = false;
    worker.onUpdate.removeHandler(onUpdate);
  };
}
