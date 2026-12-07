/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable } from '@cloudbeaver/core-di';
import { RESOURCE_MANAGER_SETTINGS_GROUP } from '@cloudbeaver/core-resource-manager';
import { ESettingsValueType, type SettingsManagerService, type SettingsProvider, type SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const settingsSchema = schema.object({
  'plugin.resource-manager-scripts.disabled': schemaExtra.stringedBoolean().default(false),
});

type Settings = typeof settingsSchema;

export class ResourceManagerScriptsSettingsService extends Disposable {
  readonly settings: SettingsProvider<Settings>;

  private unregisterSettings?: () => void;
  private registering = false;
  private retired = false;

  get disabled(): boolean {
    return this.settings.getValue('plugin.resource-manager-scripts.disabled');
  }

  constructor(
    settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
    this.settings = settingsProviderService.createSettings(settingsSchema);
  }

  register(): void {
    if (this.retired || this.registering || this.unregisterSettings) {
      return;
    }

    this.registering = true;

    try {
      const unregister = this.settingsManagerService.registerSettings<Settings>(() => [
        {
          group: RESOURCE_MANAGER_SETTINGS_GROUP,
          key: 'plugin.resource-manager-scripts.disabled',
          access: {
            scope: ['role'],
          },
          type: ESettingsValueType.Checkbox,
          name: 'plugin_resource_manager_scripts_disable',
          description: 'plugin_resource_manager_scripts_disable_description',
        },
      ]);

      if (this.retired) {
        unregister();
      } else {
        this.unregisterSettings = unregister;
      }
    } finally {
      this.registering = false;
    }
  }

  protected override dispose(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const unregister = this.unregisterSettings;
    this.unregisterSettings = undefined;

    try {
      this.settings.dispose();
    } finally {
      unregister?.();
    }
  }
}
