/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2025 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { ESettingsValueType, SettingsManagerService, SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';
import { NAVIGATION_TREE_SETTINGS_GROUP } from '@cloudbeaver/core-navigation-tree';

import { createElementsTreeSettings } from './NavigationTree/ElementsTree/ElementsTreeTools/NavigationTreeSettings/createElementsTreeSettings.js';
import type { IElementsTreeSettings } from './NavigationTree/ElementsTree/useElementsTree.js';

const defaultSettings = schema.object({
  'plugin.navigation-tree.disabled': schemaExtra.stringedBoolean().default(false),
  'plugin.navigation-tree.filter': schemaExtra.stringedBoolean().default(false),
  'plugin.navigation-tree.groupByProject': schemaExtra.stringedBoolean().default(true),
});

export type NavigationTreeSettings = schema.infer<typeof defaultSettings>;

@injectable(() => [SettingsProviderService, SettingsManagerService])
export class NavigationTreeSettingsService {
  get disabled(): boolean {
    return this.settings.getValue('plugin.navigation-tree.disabled');
  }

  get filter(): boolean {
    return this.settings.getValue('plugin.navigation-tree.filter');
  }

  get groupByProject(): boolean {
    return this.settings.getValue('plugin.navigation-tree.groupByProject');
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
      filter: computed,
      groupByProject: computed,
    });
  }

  createTreeSettings(): IElementsTreeSettings {
    return createElementsTreeSettings({ filter: this.filter, projects: this.groupByProject });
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
