/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type IServiceCollection, value, IPreloadService, ModuleRegistry } from '@cloudbeaver/core-di';
import { ServiceWorkerService } from './ServiceWorkerService.js';
import { ServiceWorkerBootstrap } from './ServiceWorkerBootstrap.js';
import { LocalStorageSaveService } from './LocalStorageSaveService.js';
import { IndexedDBService } from './IndexedDB/IndexedDBService.js';

export { ServiceWorkerBootstrap } from './ServiceWorkerBootstrap.js';

export function createBrowserStorage(): { indexedDB: IndexedDBService; save: LocalStorageSaveService } {
  const indexedDB = new IndexedDBService();
  return { indexedDB, save: new LocalStorageSaveService(indexedDB) };
}

export function bindBrowserStorage(services: IServiceCollection, source: ReturnType<typeof createBrowserStorage>): void {
  services.addTransient(IndexedDBService, value(source.indexedDB)).addTransient(LocalStorageSaveService, value(source.save));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-browser',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(IPreloadService, provider => new ServiceWorkerBootstrap(provider.getService(ServiceWorkerService)))

      .addSingleton(ServiceWorkerService);

    if (!serviceCollection.getDescriptors(IndexedDBService).length) {
      serviceCollection.addSingleton(IndexedDBService).addSingleton(LocalStorageSaveService);
    }
  },
});
