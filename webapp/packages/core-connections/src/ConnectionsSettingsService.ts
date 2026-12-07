/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable } from '@cloudbeaver/core-di';
import { ESettingsValueType, type SettingsManagerService, type SettingsProvider, type SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';
import { CONNECTIONS_SETTINGS_GROUP } from './CONNECTIONS_SETTINGS_GROUP.js';

const settingsSchema = schema.object({
  'core.connections.disabled': schemaExtra.stringedBoolean().default(false),
});

export type ConnectionsSettings = schema.infer<typeof settingsSchema>;

export class ConnectionsSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('core.connections.disabled');
  }
  readonly settings: SettingsProvider<typeof settingsSchema>;

  private unregisterSettings?: () => void;
  private retired = false;

  constructor(
    settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
    this.settings = settingsProviderService.createSettings(settingsSchema);
  }

  register(): void {
    if (this.retired || this.unregisterSettings) {
      return;
    }

    this.unregisterSettings = this.settingsManagerService.registerSettings<typeof settingsSchema>(() => [
      {
        group: CONNECTIONS_SETTINGS_GROUP,
        key: 'core.connections.disabled',
        access: {
          scope: ['role'],
        },
        name: 'core_connections_settings_disable',
        description: 'core_connections_settings_disable_description',
        type: ESettingsValueType.Checkbox,
      },
    ]);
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
