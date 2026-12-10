/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ServiceWorkerService } from './ServiceWorkerService.js';
import { ServiceWorkerBootstrap } from './ServiceWorkerBootstrap.js';
import { LocalStorageSaveService } from './LocalStorageSaveService.js';
import { IndexedDBService } from './IndexedDB/IndexedDBService.js';

export default Layer.module(
  ServiceWorkerBootstrap,
  IndexedDBService,
  ServiceWorkerService,
  LocalStorageSaveService,
);
