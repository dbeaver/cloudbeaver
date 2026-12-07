/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.resource-manager.disabled': schemaExtra.stringedBoolean().default(false), //! use resourceManagerEnabled in server config instead
});

export type ResourceManagerSettingsSchema = typeof defaultSettings;
export type ResourceManagerSettings = schema.infer<ResourceManagerSettingsSchema>;

export class ResourceManagerSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.resource-manager.disabled');
  }

  get settings(): SettingsProvider<ResourceManagerSettingsSchema> {
    return this.activate();
  }

  private provider?: SettingsProvider<ResourceManagerSettingsSchema>;
  private retired = false;

  constructor(private readonly settingsProviderService: SettingsProviderService) {}

  activate(): SettingsProvider<ResourceManagerSettingsSchema> {
    if (this.retired && !this.provider) {
      throw new Error('Resource Manager settings have been disposed');
    }

    return (this.provider ??= this.settingsProviderService.createSettings(defaultSettings));
  }

  [Symbol.dispose](): void {
    if (!this.retired) {
      this.retired = true;
      this.provider?.dispose();
    }
  }
}
