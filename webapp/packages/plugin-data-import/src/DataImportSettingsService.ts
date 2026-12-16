/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { HIGHEST_SETTINGS_LAYER } from '@cloudbeaver/core-root';
import {
  createSettingsOverrideResolver,
  SettingsManagerService,
  SettingsProvider,
  SettingsProviderService,
  SettingsResolverService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.data-import.disabled': schemaExtra.stringedBoolean().default(false),
});

export type DataImportSettings = schema.infer<typeof defaultSettings>;
export type DataImportSettingsSchema = typeof defaultSettings;

export class DataImportSettingsService {
  private readonly settingsProviderService = inject(SettingsProviderService);
  private readonly settingsManagerService = inject(SettingsManagerService);
  private readonly settingsResolverService = inject(SettingsResolverService);

  get disabled(): boolean {
    return this.settings.getValue('plugin.data-import.disabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;

  constructor() {
    // Some settings registered in plugin-data-editor-public-settings & permissions
    this.settings = this.settingsProviderService.createSettings(defaultSettings);

    this.settingsResolverService.addResolver(
      HIGHEST_SETTINGS_LAYER,
      createSettingsOverrideResolver<DataImportSettingsSchema>(this.settingsProviderService.settingsResolver, {
        'plugin.data-import.disabled': {
          key: 'permission.data-editor.import',
          map: value => !value,
        },
      }),
    );

    this.settingsManagerService.registerSettings<typeof defaultSettings>(() => []);
  }
}
