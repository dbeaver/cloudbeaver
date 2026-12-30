/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { ESettingsValueType, SettingsManagerService, SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';
import { NAVIGATION_TREE_SETTINGS_GROUP } from '@cloudbeaver/core-navigation-tree';

const defaultSettings = schema.object({
  'plugin.navigation-tree.disabled': schemaExtra.stringedBoolean().default(false),
  'plugin.navigation-tree.defaultFilter': schemaExtra.stringedBoolean().default(false),
  'plugin.navigation-tree.defaultGroupByProject': schemaExtra.stringedBoolean().default(true),
});

export type NavigationTreeSettings = schema.infer<typeof defaultSettings>;

@injectable(() => [SettingsProviderService, SettingsManagerService])
export class NavigationTreeSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.navigation-tree.disabled');
  }

  get defaultFilter(): boolean {
    return this.settings.getValue('plugin.navigation-tree.defaultFilter');
  }

  get defaultGroupByProject(): boolean {
    return this.settings.getValue('plugin.navigation-tree.defaultGroupByProject');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    this.settings = this.settingsProviderService.createSettings(defaultSettings);

    this.registerSettings();

    makeObservable(this, {
      disabled: computed,
      defaultFilter: computed,
      defaultGroupByProject: computed,
    });
  }

  private registerSettings() {
    this.settingsManagerService.registerSettings<typeof defaultSettings>(() => [
      {
        group: NAVIGATION_TREE_SETTINGS_GROUP,
        key: 'plugin.navigation-tree.disabled',
        access: {
          scope: ['role'],
        },
        type: ESettingsValueType.Checkbox,
        name: 'plugin_navigation_tree_settings_disable',
        description: 'plugin_navigation_tree_settings_disable_description',
      },
    ]);
  }
}
