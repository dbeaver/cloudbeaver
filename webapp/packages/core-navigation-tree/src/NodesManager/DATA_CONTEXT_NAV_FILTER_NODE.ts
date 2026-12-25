/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';

import type { NavNode } from './EntityTypes.js';

export const DATA_CONTEXT_NAV_FILTER_NODE = createDataContext<NavNode | undefined>('nav-filter-node');
