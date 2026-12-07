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

import { TOOLS_PANEL_SETTINGS_GROUP } from './TOOLS_PANEL_SETTINGS_GROUP.js';

const settingsSchema = schema.object({
  'plugin.tools-panel.disabled': schemaExtra.stringedBoolean().default(false),
});

type Settings = typeof settingsSchema;

export class ToolsPanelSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.tools-panel.disabled');
  }

  get settings(): SettingsProvider<Settings> {
    if (!this.provider) {
      if (this.retired) {
        throw new Error('Tools panel settings have been disposed');
      }

      this.provider = this.settingsProviderService.createSettings(settingsSchema);
    }

    return this.provider;
  }

  private provider?: SettingsProvider<Settings>;
  private unregister?: () => void;
  private retired = false;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
  }

  register(): void {
    if (this.retired || this.unregister) {
      return;
    }

    void this.settings;
    this.unregister = this.settingsManagerService.registerSettings<Settings>(() => [
      {
        key: 'plugin.tools-panel.disabled',
        access: {
          scope: ['server', 'role'],
        },
        group: TOOLS_PANEL_SETTINGS_GROUP,
        type: ESettingsValueType.Checkbox,
        name: 'plugin_tools_panel_settings_disable_label',
        description: 'plugin_tools_panel_settings_disable_description',
      },
    ]);
  }

  protected override dispose(): void {
    this.retired = true;
    const unregister = this.unregister;
    this.unregister = undefined;

    try {
      this.provider?.dispose();
    } finally {
      unregister?.();
    }
  }
}
