/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserConfigurationStorage } from '@cloudbeaver/core-authentication';
import { useUserData } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { NavigationTreeSettingsService } from '../NavigationTreeSettingsService.js';
import {
  createElementsTreeSettings,
  validateElementsTreeSettings,
} from './ElementsTree/ElementsTreeTools/NavigationTreeSettings/createElementsTreeSettings.js';
import type { IElementsTreeSettings } from './ElementsTree/useElementsTree.js';
import { getNavigationTreeUserSettingsId } from './getNavigationTreeUserSettingsId.js';

export function useNavigationTreeSettings(root: string): IElementsTreeSettings {
  const navigationTreeSettingsService = useService(NavigationTreeSettingsService);
  const userConfigurationStorage = useService(UserConfigurationStorage);

  return useUserData(
    getNavigationTreeUserSettingsId(root),
    () =>
      createElementsTreeSettings({
        filter: navigationTreeSettingsService.defaultFilter,
        projects: navigationTreeSettingsService.defaultGroupByProject,
      }),
    undefined,
    validateElementsTreeSettings,
    userConfigurationStorage,
  );
}
