/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';

export type { IVersion, ReleaseCatalog } from './ReleaseCatalog.js';
export { readFrontendVersion } from './readFrontendVersion.js';
export * from './VersionService.js';
export * from './useAppVersion.js';
export * from './useReleaseCatalog.js';
