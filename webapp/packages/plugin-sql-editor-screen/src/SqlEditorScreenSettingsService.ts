/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable } from '@cloudbeaver/core-di';
import { HIGHEST_SETTINGS_LAYER } from '@cloudbeaver/core-root';
import {
  createSettingsOverrideResolver,
  type SettingsProvider,
  type SettingsProviderService,
  type SettingsResolverService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.sql-editor-screen.enabled': schemaExtra.stringedBoolean().default(true),
});

type SqlEditorScreenSettingsSchema = typeof defaultSettings;
export type SqlEditorSettings = schema.infer<SqlEditorScreenSettingsSchema>;

export class SqlEditorScreenSettingsService extends Disposable {
  get enabled(): boolean {
    return this.settings.getValue('plugin.sql-editor-screen.enabled');
  }

  get settings(): SettingsProvider<SqlEditorScreenSettingsSchema> {
    if (!this.provider) {
      throw new Error('SQL editor screen settings are not active');
    }

    return this.provider;
  }

  private provider?: SettingsProvider<SqlEditorScreenSettingsSchema>;
  private unregisterOverride?: () => void;
  private registering = false;
  private retired = false;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsResolverService: SettingsResolverService,
  ) {
    super();
  }

  register(): void {
    if (this.provider || this.registering || this.retired) {
      return;
    }

    this.registering = true;

    try {
      const settings = this.settingsProviderService.createSettings(defaultSettings);

      if (this.retired) {
        settings.dispose();
        return;
      }

      this.provider = settings;

      const source = this.settingsProviderService.settingsResolver;
      const resolver = createSettingsOverrideResolver<SqlEditorScreenSettingsSchema>(source, {
        'plugin.sql-editor-screen.enabled': {
          key: 'permission.sql.script.execution',
          filter: value => !value,
        },
      });

      const unregister = () => {
        try {
          if (this.settingsResolverService.hasResolver(HIGHEST_SETTINGS_LAYER, resolver)) {
            this.settingsResolverService.removeResolver(HIGHEST_SETTINGS_LAYER, resolver);
          }
        } finally {
          source.onChange.removeNext(resolver.onChange);
        }
      };

      try {
        this.settingsResolverService.addResolver(HIGHEST_SETTINGS_LAYER, resolver);
      } catch (error) {
        unregister();
        throw error;
      }

      if (this.retired) {
        unregister();
      } else {
        this.unregisterOverride = unregister;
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
    const unregister = this.unregisterOverride;
    this.unregisterOverride = undefined;

    try {
      this.provider?.dispose();
    } finally {
      unregister?.();
    }
  }
}
