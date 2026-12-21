/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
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

@injectable(() => [SettingsProviderService, SettingsManagerService, SettingsResolverService])
export class DataImportSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.data-import.disabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;
  private readonly release: () => void;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly settingsResolverService: SettingsResolverService,
  ) {
    // Some settings registered in plugin-data-editor-public-settings & permissions
    this.settings = this.settingsProviderService.createSettings(defaultSettings);

    const source = this.settingsProviderService.settingsResolver;
    const resolver = createSettingsOverrideResolver<DataImportSettingsSchema>(source, {
      'plugin.data-import.disabled': {
        key: 'permission.data-editor.import',
        map: value => !value,
      },
    });

    let unregister: (() => void) | undefined;
    this.release = () => {
      unregister?.();

      if (this.settingsResolverService.hasResolver(HIGHEST_SETTINGS_LAYER, resolver)) {
        this.settingsResolverService.removeResolver(HIGHEST_SETTINGS_LAYER, resolver);
      }

      source.onChange.removeNext(resolver.onChange);
      this.settings.dispose();
    };

    try {
      this.settingsResolverService.addResolver(HIGHEST_SETTINGS_LAYER, resolver);
      unregister = this.settingsManagerService.registerSettings<typeof defaultSettings>(() => []);
    } catch (error) {
      this.release();
      throw error;
    }
  }

  [Symbol.dispose](): void {
    this.release();
  }
}
