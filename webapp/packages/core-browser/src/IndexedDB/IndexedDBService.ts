/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import type { IndexedDB } from './IndexedDB.js';

export class IndexedDBService {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  register(db: IndexedDB): void {
    // TODO: implement
  }
}

export class IndexedDBRegistry extends Context.Service<IndexedDBRegistry, IndexedDBService>()('@cloudbeaver/core-browser/IndexedDBRegistry') {
  static readonly layer = Layer.sync(IndexedDBRegistry, () => new IndexedDBService());
}
