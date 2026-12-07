/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CONNECTIONS_SETTINGS_GROUP } from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ESettingsValueType, SettingsManagerService, type SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.connections.hideConnectionViewForUsers': schemaExtra.stringedBoolean().default(false),
});

export type PluginConnectionsSettings = schema.infer<typeof defaultSettings>;

@injectable(() => [SettingsProviderService, SettingsManagerService])
export class PluginConnectionsSettingsService extends Bootstrap {
  get hideConnectionViewForUsers(): boolean {
    return this.settings.getValue('plugin.connections.hideConnectionViewForUsers');
  }
  get settings(): SettingsProvider<typeof defaultSettings> {
    if (this.retired && !this.provider) {
      throw new Error('Connection settings have been disposed');
    }

    return (this.provider ??= this.settingsProviderService.createSettings(defaultSettings));
  }

  private provider?: SettingsProvider<typeof defaultSettings>;
  private unregisterSettings?: () => void;
  private retired = false;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
  }

  override register(): void {
    if (this.retired || this.unregisterSettings) {
      return;
    }

    this.provider ??= this.settingsProviderService.createSettings(defaultSettings);
    this.unregisterSettings = this.settingsManagerService.registerSettings<typeof defaultSettings>(() => [
      {
        key: 'plugin.connections.hideConnectionViewForUsers',
        type: ESettingsValueType.Checkbox,
        access: {
          scope: ['role'],
        },
        name: 'plugin_connections_settings_hide_connections_view_name',
        description: 'plugin_connections_settings_hide_connections_view_description',
        group: CONNECTIONS_SETTINGS_GROUP,
      },
    ]);
  }

  protected override dispose(): void {
    this.retired = true;
    const unregister = this.unregisterSettings;
    this.unregisterSettings = undefined;

    try {
      unregister?.();
    } finally {
      this.provider?.dispose();
    }
  }
}
