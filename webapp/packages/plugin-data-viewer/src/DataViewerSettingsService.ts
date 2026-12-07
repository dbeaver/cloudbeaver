/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { HIGHEST_SETTINGS_LAYER, type ServerSettingsManagerService, type SettingsTransformationService } from '@cloudbeaver/core-root';
import {
  createSettingsOverrideResolver,
  ESettingsValueType,
  type ISettingDescription,
  type SettingsManagerService,
  type SettingsProvider,
  type SettingsProviderService,
  type SettingsResolverService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';
import { DATA_EDITOR_SETTINGS_GROUP } from './DATA_EDITOR_SETTINGS_GROUP.js';

const FETCH_MIN = 10;
const FETCH_MAX = 5000;
const DEFAULT_FETCH_SIZE = 200;

const defaultSettings = schema.object({
  'plugin.data-viewer.disableEdit': schemaExtra.stringedBoolean().default(false),
  'plugin.data-viewer.disableCopyData': schemaExtra.stringedBoolean().default(false),
  'plugin.data-viewer.fetchMax': schema.coerce.number().min(FETCH_MIN).default(FETCH_MAX),
  'resultset.maxrows': schema.coerce.number().min(FETCH_MIN).max(FETCH_MAX).default(DEFAULT_FETCH_SIZE),
  'plugin.data-viewer.export.disabled': schemaExtra.stringedBoolean().default(false),
});

export type DataViewerSettingsSchema = typeof defaultSettings;
export type DataViewerSettings = schema.infer<DataViewerSettingsSchema>;

export class DataViewerSettingsService {
  get disableEdit(): boolean {
    return this.settings.getValue('plugin.data-viewer.disableEdit');
  }

  get disableCopyData(): boolean {
    return this.settings.getValue('plugin.data-viewer.disableCopyData');
  }

  get disableExportData(): boolean {
    return this.settings.getValue('plugin.data-viewer.export.disabled');
  }

  get maxFetchSize(): number {
    return this.settings.getValue('plugin.data-viewer.fetchMax');
  }

  get minFetchSize(): number {
    return FETCH_MIN;
  }

  get defaultFetchSize(): number {
    return this.settings.getValue('resultset.maxrows');
  }

  get settings(): SettingsProvider<DataViewerSettingsSchema> {
    if (!this.provider) {
      throw new Error('Data Viewer settings are not active');
    }

    return this.provider;
  }

  private provider?: SettingsProvider<DataViewerSettingsSchema>;
  private readonly releases: Array<() => void> = [];
  private registering = false;
  private retired = false;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly settingsResolverService: SettingsResolverService,
    private readonly settingsTransformationService: SettingsTransformationService,
    private readonly serverSettingsManagerService: ServerSettingsManagerService,
  ) {}

  register(): void {
    if (this.retired || this.registering || this.provider) {
      return;
    }

    this.registering = true;

    try {
      // Some settings registered in plugin-data-editor-public-settings & permissions
      const provider = this.settingsProviderService.createSettings(defaultSettings);

      if (!this.retain(() => provider.dispose())) {
        return;
      }

      this.provider = provider;
      const source = this.settingsProviderService.settingsResolver;
      const resolver = createSettingsOverrideResolver<DataViewerSettingsSchema>(source, {
        'plugin.data-viewer.disableEdit': {
          key: 'permission.data-editor.editing',
          map: value => !value,
        },
        'plugin.data-viewer.disableCopyData': {
          key: 'permission.data-editor.copy',
          map: value => !value,
        },
        'plugin.data-viewer.export.disabled': {
          key: 'permission.data-editor.export',
          map: value => !value,
        },
      });

      if (!this.retain(() => source.onChange.removeNext(resolver.onChange))) {
        return;
      }

      try {
        this.settingsResolverService.addResolver(HIGHEST_SETTINGS_LAYER, resolver);
      } finally {
        this.retain(() => {
          if (this.settingsResolverService.hasResolver(HIGHEST_SETTINGS_LAYER, resolver)) {
            this.settingsResolverService.removeResolver(HIGHEST_SETTINGS_LAYER, resolver);
          } else {
            resolver.onChange.removeNext(this.settingsResolverService.onChange);
          }
        });
      }

      if (!this.retired) {
        this.registerSettings();
      }
    } finally {
      this.registering = false;
    }
  }

  [Symbol.dispose](): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const failures: unknown[] = [];

    for (const release of this.releases.splice(0).reverse()) {
      try {
        release();
      } catch (error) {
        failures.push(error);
      }
    }

    if (failures.length > 0) {
      throw new AggregateError(failures, 'Data Viewer settings cleanup failed');
    }
  }

  private retain(release: () => void): boolean {
    if (this.retired) {
      release();
      return false;
    }

    this.releases.push(release);

    return true;
  }

  getDefaultRowsCount(count?: number): number {
    if (typeof count === 'number' && Number.isNaN(count)) {
      count = 0;
    }

    return count !== undefined ? Math.max(this.minFetchSize, Math.min(count, this.maxFetchSize)) : this.defaultFetchSize;
  }

  private registerSettings(): void {
    const releaseTransformer = this.settingsTransformationService.setSettingTransformer(
      'resultset.maxrows',
      setting =>
        ({
          ...setting,
          name: 'settings_data_editor_fetch_default_name',
          description: 'settings_data_editor_fetch_default_description',
          group: DATA_EDITOR_SETTINGS_GROUP,
        }) as ISettingDescription<DataViewerSettings>,
    );

    if (!this.retain(releaseTransformer)) {
      return;
    }

    const releaseSettings = this.settingsManagerService.registerSettings<typeof defaultSettings>(() => {
      const settings: ISettingDescription<DataViewerSettings>[] = [
        {
          key: 'plugin.data-viewer.fetchMax',
          access: {
            scope: ['server', 'role'],
          },
          type: ESettingsValueType.Input,
          name: 'settings_data_editor_fetch_max_name',
          description: 'settings_data_editor_fetch_max_description',
          group: DATA_EDITOR_SETTINGS_GROUP,
        },
      ];

      if (!this.serverSettingsManagerService.providedSettings.has('resultset.maxrows')) {
        settings.push({
          key: 'resultset.maxrows',
          access: {
            scope: ['server', 'client'],
          },
          type: ESettingsValueType.Input,
          name: 'settings_data_editor_fetch_default_name',
          description: 'settings_data_editor_fetch_default_description',
          group: DATA_EDITOR_SETTINGS_GROUP,
        });
      }

      return settings;
    });

    this.retain(releaseSettings);
  }
}
