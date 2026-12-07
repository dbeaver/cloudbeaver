/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable } from '@cloudbeaver/core-di';
import { ESettingsValueType, INTERFACE_SETTINGS_GROUP, type SettingsManagerService } from '@cloudbeaver/core-settings';

import type { ThemeService } from './ThemeService.js';
import type { IThemeSettingsSchema } from './ThemeSettingsService.js';

export interface IThemeSettingsRegistrationInputs {
  readonly themeService: Pick<ThemeService, 'themes'>;
  readonly settingsManagerService: Pick<SettingsManagerService, 'registerSettings'>;
}

export function registerThemeSettings({ themeService, settingsManagerService }: IThemeSettingsRegistrationInputs): () => void {
  return settingsManagerService.registerSettings<IThemeSettingsSchema>(() => [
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

export class ThemeSettingsManagementService extends Disposable {
  private unregisterSettings?: () => void;
  private retired = false;

  constructor(
    private readonly themeService: ThemeService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
  }

  register(): void {
    if (this.retired || this.unregisterSettings) {
      return;
    }

    this.unregisterSettings = registerThemeSettings({ themeService: this.themeService, settingsManagerService: this.settingsManagerService });
  }

  protected override dispose(): void {
    this.retired = true;
    const unregister = this.unregisterSettings;
    this.unregisterSettings = undefined;
    unregister?.();
  }
}
