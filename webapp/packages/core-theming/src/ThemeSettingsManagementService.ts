/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ESettingsValueType, INTERFACE_SETTINGS_GROUP, type SettingsManagerService } from '@cloudbeaver/core-settings';

import type { ThemeService } from './ThemeService.js';
import type { IThemeSettingsSchema } from './ThemeSettingsService.js';

export class ThemeSettingsManagementService {
  constructor(themeService: ThemeService, settingsManagerService: SettingsManagerService) {
    settingsManagerService.registerSettings<IThemeSettingsSchema>(() => [
      {
        key: 'core.theming.theme',
        access: {
          scope: ['server', 'client'],
        },
        type: ESettingsValueType.Select,
        name: 'core_theming_settings_theme_name',
        description: 'core_theming_settings_theme_description',
        options: themeService.themes.map(theme => ({ value: theme.id, name: theme.name })),
        group: INTERFACE_SETTINGS_GROUP,
      },
    ]);
  }
}
