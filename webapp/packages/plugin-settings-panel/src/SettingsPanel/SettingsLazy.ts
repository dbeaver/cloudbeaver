/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';

export type { ISettingsCatalogBinding } from './SettingsCatalogBinding.js';

export const Settings = importLazyComponent(() => import('./SettingsWithServices.js').then(m => m.SettingsWithServices));
export const BoundSettings = importLazyComponent(() => import('./Settings.js').then(m => m.BoundSettings));
