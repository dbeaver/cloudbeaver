/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import {
  ESettingsValueType,
  INTERFACE_SETTINGS_GROUP,
  SettingsCatalog,
  type SettingsManagerService,
  type SettingsProvider,
  SettingsProviders,
  type SettingsProviderService,
} from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const settings = schema.object({
  'plugin.navigation-tabs.multipleRows': schemaExtra.stringedBoolean().default(false),
});

type Settings = typeof settings;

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

export class NavigationTabPreferences extends Context.Service<NavigationTabPreferences, Effect.Effect<NavigationTabsSettingsService>>()(
  '@cloudbeaver/plugin-navigation-tabs/NavigationTabPreferences',
) {
  static readonly layer = Layer.effect(
    NavigationTabPreferences,
    Effect.gen(function* makeNavigationTabPreferences() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;

      return yield* Effect.cached(Effect.sync(() => new NavigationTabsSettingsService(providers, catalog)));
    }),
  );
}
