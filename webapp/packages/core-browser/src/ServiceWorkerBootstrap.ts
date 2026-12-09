/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IPreloadService } from '@cloudbeaver/core-di';

import { AppServiceWorker, type ServiceWorkerService } from './ServiceWorkerService.js';

export class ServiceWorkerBootstrap implements IPreloadService {
  constructor(private readonly serviceWorkerService: ServiceWorkerService) {}
  async register(): Promise<void> {
    await this.serviceWorkerService.register();
  }
  async load(): Promise<void> {
    await this.serviceWorkerService.load();
  }
}

export class ServiceWorkerPreload extends Context.Service<ServiceWorkerPreload, Effect.Effect<IPreloadService>>()(
  '@cloudbeaver/core-browser/ServiceWorkerPreload',
) {
  static readonly layer = Layer.effect(
    ServiceWorkerPreload,
    Effect.gen(function* makeServiceWorkerPreload() {
      const worker = yield* AppServiceWorker;

      return yield* Effect.cached(Effect.map(worker, service => new ServiceWorkerBootstrap(service)));
    }),
  );
}
