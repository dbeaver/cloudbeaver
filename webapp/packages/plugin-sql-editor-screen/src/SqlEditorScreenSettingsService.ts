/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { HIGHEST_SETTINGS_LAYER } from '@cloudbeaver/core-root';
import { createSettingsOverrideResolver, type SettingsProvider, type SettingsProviderService, type SettingsResolverService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.sql-editor-screen.enabled': schemaExtra.stringedBoolean().default(true),
});

type SqlEditorScreenSettingsSchema = typeof defaultSettings;
export type SqlEditorSettings = schema.infer<SqlEditorScreenSettingsSchema>;

export class SqlEditorScreenSettingsService {
  get enabled(): boolean {
    return this.settings.getValue('plugin.sql-editor-screen.enabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;
  private readonly permissionsOverride: ReturnType<typeof createSettingsOverrideResolver<SqlEditorScreenSettingsSchema>>;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsResolverService: SettingsResolverService,
  ) {
    this.settings = this.settingsProviderService.createSettings(defaultSettings);
    this.permissionsOverride = createSettingsOverrideResolver<SqlEditorScreenSettingsSchema>(this.settingsProviderService.settingsResolver, {
      'plugin.sql-editor-screen.enabled': {
        key: 'permission.sql.script.execution',
        filter: value => !value,
      },
    });
    this.settingsResolverService.addResolver(HIGHEST_SETTINGS_LAYER, this.permissionsOverride);
  }

  releaseResolver(): void {
    this.settingsResolverService.removeResolver(HIGHEST_SETTINGS_LAYER, this.permissionsOverride);
  }
}
