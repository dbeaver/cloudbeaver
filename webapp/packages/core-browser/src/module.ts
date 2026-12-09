/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, factory, IPreloadService, ModuleRegistry } from '@cloudbeaver/core-di';
import { AppServiceWorker, ServiceWorkerService } from './ServiceWorkerService.js';
import { ServiceWorkerPreload } from './ServiceWorkerBootstrap.js';
import { BrowserStorage, LocalStorageSaveService } from './LocalStorageSaveService.js';
import { IndexedDBRegistry, IndexedDBService } from './IndexedDB/IndexedDBService.js';

export const browserStorageLayer = BrowserStorage.layer.pipe(Layer.provideMerge(IndexedDBRegistry.layer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-browser',
  effectLayer: Layer.merge(browserStorageLayer, ServiceWorkerPreload.layer.pipe(Layer.provideMerge(AppServiceWorker.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(IPreloadService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServiceWorkerPreload)), App))
      .addSingleton(IndexedDBService, factory(app => app.getEffectService(IndexedDBRegistry), App))
      .addSingleton(ServiceWorkerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppServiceWorker)), App))
      .addSingleton(LocalStorageSaveService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(BrowserStorage).service), App));
  },
});
