/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';

export type { IBoundNotificationsProps } from './BoundNotifications.js';
export const BoundNotifications = importLazyComponent(() => import('./BoundNotifications.js').then(module => module.BoundNotifications));
