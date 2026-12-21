/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { bindBrowserStorage, createBrowserStorage } from '@cloudbeaver/core-browser/module';

import { type IServiceCollection, value, ModuleRegistry } from '@cloudbeaver/core-di';
import { StorageService } from './StorageService.js';

export function createProductStorage(): { browser: ReturnType<typeof createBrowserStorage>; storage: StorageService } {
  const browser = createBrowserStorage();
  return { browser, storage: new StorageService(browser.save) };
}

export function bindProductStorage(services: IServiceCollection, source: ReturnType<typeof createProductStorage>): void {
  bindBrowserStorage(services, source.browser);
  services.addTransient(StorageService, value(source.storage));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-storage',

  configure: serviceCollection => {
    if (!serviceCollection.getDescriptors(StorageService).length) {
      serviceCollection.addSingleton(StorageService);
    }
  },
});
