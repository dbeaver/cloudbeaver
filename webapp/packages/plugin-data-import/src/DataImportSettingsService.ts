/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { HIGHEST_SETTINGS_LAYER } from '@cloudbeaver/core-root';
import {
  createSettingsOverrideResolver,
  type SettingsManagerService,
  type SettingsProvider,
  type SettingsProviderService,
  type SettingsResolverService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.data-import.disabled': schemaExtra.stringedBoolean().default(false),
});

export type DataImportSettings = schema.infer<typeof defaultSettings>;
export type DataImportSettingsSchema = typeof defaultSettings;

export class DataImportSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.data-import.disabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;
  private readonly overrideResolver: ReturnType<typeof createSettingsOverrideResolver<DataImportSettingsSchema>>;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly settingsResolverService: SettingsResolverService,
  ) {
    // Some settings registered in plugin-data-editor-public-settings & permissions
    this.settings = this.settingsProviderService.createSettings(defaultSettings);

    this.overrideResolver = createSettingsOverrideResolver<DataImportSettingsSchema>(this.settingsProviderService.settingsResolver, {
      'plugin.data-import.disabled': {
        key: 'permission.data-editor.import',
        map: value => !value,
      },
    });
    this.settingsResolverService.addResolver(HIGHEST_SETTINGS_LAYER, this.overrideResolver);

    this.settingsManagerService.registerSettings<typeof defaultSettings>(() => []);
  }

  releaseListeners(): void {
    this.settingsResolverService.removeResolver(HIGHEST_SETTINGS_LAYER, this.overrideResolver);
    this.overrideResolver.dispose();
  }
}
