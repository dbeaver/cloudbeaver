/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { PreloadBootstrap, inject } from '@cloudbeaver/core-di';

import { ServiceWorkerService } from './ServiceWorkerService.js';

export class ServiceWorkerBootstrap extends PreloadBootstrap {
  private readonly serviceWorkerService = inject(ServiceWorkerService);

  override async register(): Promise<void> {
    await this.serviceWorkerService.register();
  }

  override async load(): Promise<void> {
    await this.serviceWorkerService.load();
  }
}
