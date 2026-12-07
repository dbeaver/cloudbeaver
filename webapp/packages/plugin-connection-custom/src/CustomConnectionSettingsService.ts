/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CONNECTIONS_SETTINGS_GROUP } from '@cloudbeaver/core-connections';
import { Disposable } from '@cloudbeaver/core-di';
import { ESettingsValueType, type SettingsManagerService, type SettingsProvider, type SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const settings = schema.object({
  'plugin.connection-custom.disabled': schemaExtra.stringedBoolean().default(false),
});

export class CustomConnectionSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.connection-custom.disabled');
  }
  readonly settings: SettingsProvider<typeof settings>;

  private unregisterSettings?: () => void;
  private registering = false;
  private retired = false;

  constructor(
    settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
    this.settings = settingsProviderService.createSettings(settings);
  }

  register(): void {
    if (this.retired || this.registering || this.unregisterSettings) {
      return;
    }

    this.registering = true;

    try {
      const unregister = this.settingsManagerService.registerSettings<typeof settings>(() => [
        {
          key: 'plugin.connection-custom.disabled',
          access: {
            scope: ['role'],
          },
          group: CONNECTIONS_SETTINGS_GROUP,
          name: 'plugin_connection_custom_settings_disabled_name',
          type: ESettingsValueType.Checkbox,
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
