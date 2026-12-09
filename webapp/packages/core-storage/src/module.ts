/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { browserStorageLayer } from '@cloudbeaver/core-browser/module';
import { App, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { AppStorage, StorageService } from './StorageService.js';

export const appStorageLayer = AppStorage.layer.pipe(Layer.provide(browserStorageLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-storage',
  effectLayer: appStorageLayer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(StorageService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppStorage).service), App));
  },
});
