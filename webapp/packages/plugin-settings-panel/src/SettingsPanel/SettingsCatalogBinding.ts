/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { useAutoLoadWith } from '@cloudbeaver/core-blocks';
import type { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { createContext } from 'react';

export interface ISettingsCatalogBinding {
  readonly loaderSource: Pick<SettingsManagerService, 'loaders'>;
  readonly schemaSource: Pick<SettingsProviderService, 'schema'>;
  readonly sessionExpiry: Parameters<typeof useAutoLoadWith>[0];
}

export const SettingsSchemaContext = createContext<ISettingsCatalogBinding['schemaSource'] | null>(null);
