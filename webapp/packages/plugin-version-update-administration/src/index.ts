/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { VersionUpdate as VersionUpdateComponent } from './VersionUpdate.js';

const VersionUpdate: typeof VersionUpdateComponent = importLazyComponent(() => import('./VersionUpdate.js').then(m => m.VersionUpdate));

export { VersionUpdate };
