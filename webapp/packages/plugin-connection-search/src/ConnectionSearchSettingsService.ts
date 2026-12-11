/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { CONNECTIONS_SETTINGS_GROUP } from '@cloudbeaver/core-connections';
import { ESettingsValueType, SettingsManagerService, SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const settings = schema.object({
  'plugin.connection-search.disabled': schemaExtra.stringedBoolean().default(false),
});

export class ConnectionSearchSettingsService {
  private readonly settingsProviderService = inject(SettingsProviderService);
  private readonly settingsManagerService = inject(SettingsManagerService);

  get disabled(): boolean {
    return this.settings.getValue('plugin.connection-search.disabled');
  }
  readonly settings: SettingsProvider<typeof settings>;

  constructor() {
    this.settings = this.settingsProviderService.createSettings(settings);

    this.registerSettings();
  }

  private registerSettings() {
    this.settingsManagerService.registerSettings<typeof settings>(() => [
      {
        group: CONNECTIONS_SETTINGS_GROUP,
        key: 'plugin.connection-search.disabled',
        access: {
          scope: ['server', 'role'],
        },
        type: ESettingsValueType.Checkbox,
        name: 'plugin_connection_search_settings_disable',
        description: 'plugin_connection_search_settings_disable_description',
      },
    ]);
  }
}
