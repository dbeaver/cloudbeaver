/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SettingsManagerService, SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.sql-editor-navigation-tab-resource': schema.object({}),
});

export type ResourceEditorSettings = typeof defaultSettings;

export class ResourceEditorSettingsService {
  private constructor(
    readonly settings: SettingsProvider<ResourceEditorSettings>,
    private unregisterSettings: (() => void) | undefined,
  ) {}

  static activate(settingsProviderService: SettingsProviderService, settingsManagerService: SettingsManagerService): ResourceEditorSettingsService {
    const settings = settingsProviderService.createSettings(defaultSettings);

    try {
      const unregister = settingsManagerService.registerSettings<ResourceEditorSettings>(() => []);
      return new ResourceEditorSettingsService(settings, unregister);
    } catch (error) {
      try {
        settings.dispose();
      } catch (cleanup) {
        throw new AggregateError([error, cleanup], 'Resource Editor settings registration and rollback failed');
      }

      throw error;
    }
  }

  [Symbol.dispose](): void {
    const unregister = this.unregisterSettings;

    if (!unregister) {
      return;
    }

    this.unregisterSettings = undefined;

    try {
      this.settings.dispose();
    } catch (error) {
      try {
        unregister();
      } catch (cleanup) {
        throw new AggregateError([error, cleanup], 'Resource Editor settings cleanup failed');
      }

      throw error;
    }

    unregister();
  }
}
