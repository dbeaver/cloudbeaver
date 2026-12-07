/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '../importLazyComponent.js';

export const Select = importLazyComponent(() => import('./Select.js').then(m => m.Select));
export const BoundSelect = importLazyComponent(() => import('./Select.js').then(m => m.BoundSelect));
