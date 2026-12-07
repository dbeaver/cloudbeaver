/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAutoLoadWith } from '@cloudbeaver/core-blocks';
import { useSettingsDefinitions } from '@cloudbeaver/core-root';
import type { ISettingDescription, SettingsGroup } from '@cloudbeaver/core-settings';

import type { ISettingsCatalogBinding } from './SettingsCatalogBinding.js';

interface ISettings {
  settings: Map<SettingsGroup, ISettingDescription<any>[]>;
  groups: Set<SettingsGroup>;
}

export function useSettings({ sessionExpiry, loaderSource }: ISettingsCatalogBinding, accessor?: string[]): ISettings {
  useAutoLoadWith(sessionExpiry, useSettings, loaderSource.loaders);
  const definitions = useSettingsDefinitions();

  const settings = new Map<SettingsGroup, ISettingDescription<any>[]>();
  const selected = definitions
    .filter(setting => accessor?.some(value => setting.access.scope.includes(value)))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const setting of selected) {
    settings.set(setting.group, [...(settings.get(setting.group) ?? []), setting]);
  }

  const groups = new Set(settings.keys());

  for (const group of groups) {
    if (group.parent) {
      groups.add(group.parent);
    }
  }

  return { settings, groups };
}
