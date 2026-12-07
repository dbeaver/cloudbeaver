/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import {
  ESettingsValueType,
  INTERFACE_SETTINGS_GROUP,
  SettingsManagerService,
  SettingsProvider,
  SettingsProviderService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const settings = schema.object({
  'plugin.navigation-tabs.multipleRows': schemaExtra.stringedBoolean().default(false),
});

type Settings = typeof settings;

@injectable(() => [SettingsProviderService, SettingsManagerService])
export class NavigationTabsSettingsService {
  readonly settings: SettingsProvider<Settings>;

  get hasMultipleRows(): boolean {
    return this.settings.getValue('plugin.navigation-tabs.multipleRows');
  }

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    this.settings = this.settingsProviderService.createSettings(settings);
  }

  subscribeMultipleRows(listener: () => void): () => void {
    const { onResolversChange } = this.settingsProviderService.settingsResolver;
    this.settings.onChange.addHandler(listener);
    onResolversChange.addHandler(listener);

    return () => {
      this.settings.onChange.removeHandler(listener);
      onResolversChange.removeHandler(listener);
    };
  }

  registerSettingsUI() {
    this.settingsManagerService.registerSettings<Settings>(() => [
      {
        group: INTERFACE_SETTINGS_GROUP,
        key: 'plugin.navigation-tabs.multipleRows',
        access: {
          scope: ['client'],
        },
        type: ESettingsValueType.Checkbox,
        name: 'plugin_navigation_tabs_multiple_rows',
        description: 'plugin_navigation_tabs_multiple_rows_description',
      },
    ]);
  }
}
