/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IPreloadService } from '@cloudbeaver/core-di';

import type { ServiceWorkerService } from './ServiceWorkerService.js';

export class ServiceWorkerBootstrap implements IPreloadService {
  readonly preloadId = serviceWorkerPreloadId;

  constructor(private readonly serviceWorkerService: ServiceWorkerService) {}
  async register(signal?: AbortSignal): Promise<void> {
    await this.serviceWorkerService.register(signal);
  }
  async load(signal?: AbortSignal): Promise<void> {
    await this.serviceWorkerService.load(signal);
  }
}

export const serviceWorkerPreloadId = '@cloudbeaver/core-browser/service-worker';
