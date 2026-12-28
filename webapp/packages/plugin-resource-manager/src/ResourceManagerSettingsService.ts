/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

// Keep the persisted keys used by existing clients and role overrides.
export const resourceManagerPanelSettings = schema.object({
  'plugin.resource-manager-dataset.isOpenByDefault': schemaExtra.stringedBoolean().default(false),
  'plugin.resource-manager-dataset.side': schema.union([schema.literal('right'), schema.literal('left')]).default('right'),
});

const defaultSettings = resourceManagerPanelSettings.extend({
  'plugin.resource-manager.disabled': schemaExtra.stringedBoolean().default(false), //! use resourceManagerEnabled in server config instead
});

export type ResourceManagerSettingsSchema = typeof defaultSettings;
export type ResourceManagerSettings = schema.infer<ResourceManagerSettingsSchema>;

@injectable(() => [SettingsProviderService])
export class ResourceManagerSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.resource-manager.disabled');
  }

  get isOpenByDefault(): boolean {
    return this.settings.getValue('plugin.resource-manager-dataset.isOpenByDefault');
  }

  get side(): 'left' | 'right' {
    return this.settings.getValue('plugin.resource-manager-dataset.side');
  }

  readonly settings: SettingsProvider<ResourceManagerSettingsSchema>;

  constructor(private readonly settingsProviderService: SettingsProviderService) {
    this.settings = this.settingsProviderService.createSettings(defaultSettings);
  }
}
