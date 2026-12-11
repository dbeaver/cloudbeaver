/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { AdministrationTabList as AdministrationTabListComponent } from './AdministrationTabList.js';

export const AdministrationTabList: typeof AdministrationTabListComponent = importLazyComponent(() =>
  import('./AdministrationTabList.js').then(m => m.AdministrationTabList),
);
