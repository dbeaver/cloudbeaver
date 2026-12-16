/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EAdminPermission, HIGHEST_SETTINGS_LAYER, SessionPermissionsResource } from '@cloudbeaver/core-root';
import {
  createSettingsOverrideResolver,
  ESettingsValueType,
  SettingsManagerService,
  SettingsProvider,
  SettingsProviderService,
  SettingsResolverService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';
import { CONNECTIONS_SETTINGS_GROUP } from './CONNECTIONS_SETTINGS_GROUP.js';

const READ_METADATA = 'permission.connection.metadata.read';

const settingsSchema = schema.object({
  'core.connections.disabled': schemaExtra.stringedBoolean().default(false),
  'core.connections.readMetadata': schemaExtra.stringedBoolean().optional(),
});

export type ConnectionsSettings = schema.infer<typeof settingsSchema>;

@injectable(() => [SettingsProviderService, SettingsManagerService, SettingsResolverService, SessionPermissionsResource])
export class ConnectionsSettingsService {
  get canReadMetadata(): boolean {
    return (
      this.sessionPermissionsResource.has(EAdminPermission.admin) ||
      (this.settings.getValue('core.connections.readMetadata') ?? this.sessionPermissionsResource.has(READ_METADATA))
    );
  }

  get disabled(): boolean {
    return this.settings.getValue('core.connections.disabled');
  }
  readonly settings: SettingsProvider<typeof settingsSchema>;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
    settingsResolverService: SettingsResolverService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
  ) {
    this.settings = this.settingsProviderService.createSettings(settingsSchema);
    settingsResolverService.addResolver(
      HIGHEST_SETTINGS_LAYER,
      createSettingsOverrideResolver<typeof settingsSchema>(this.settingsProviderService.settingsResolver, {
        'core.connections.readMetadata': READ_METADATA,
      }),
    );

    this.registerSettings();
  }

  private registerSettings() {
    this.settingsManagerService.registerSettings<typeof settingsSchema>(() => [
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
}
