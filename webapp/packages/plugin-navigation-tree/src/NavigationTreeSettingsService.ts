/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';

import { Disposable } from '@cloudbeaver/core-di';
import { NAVIGATION_TREE_SETTINGS_GROUP } from '@cloudbeaver/core-navigation-tree';
import { ESettingsValueType, type SettingsManagerService, type SettingsProvider, type SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.navigation-tree.disabled': schemaExtra.stringedBoolean().default(false),
});

export type NavigationTreeSettings = schema.infer<typeof defaultSettings>;

export class NavigationTreeSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.navigation-tree.disabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;

  private unregisterSettings?: () => void;
  private registering = false;
  private retired = false;

  constructor(
    settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();

    makeObservable(this, {
      disabled: computed,
    });

    this.settings = settingsProviderService.createSettings(defaultSettings);
  }

  register(): void {
    if (this.retired || this.registering || this.unregisterSettings) {
      return;
    }

    this.registering = true;

    try {
      const unregister = this.settingsManagerService.registerSettings<typeof defaultSettings>(() => [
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

      if (this.retired) {
        unregister();
      } else {
        this.unregisterSettings = unregister;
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
    const unregister = this.unregisterSettings;
    this.unregisterSettings = undefined;

    try {
      this.settings.dispose();
    } finally {
      unregister?.();
    }
  }
}
