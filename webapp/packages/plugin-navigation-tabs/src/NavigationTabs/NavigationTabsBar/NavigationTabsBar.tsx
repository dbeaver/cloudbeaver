/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo, type ReactElement } from 'react';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { useService } from '@cloudbeaver/core-di';

import { NavigationTabsService } from '../NavigationTabsService.js';
import { NavigationTabsSettingsService } from '../NavigationTabsSettingsService.js';
import { BoundNavigationTabsBar } from './BoundNavigationTabsBar.js';
import { bindNavigationTabsBar } from './navigationTabsBarBinding.js';

export function NavigationTabsBar({ className }: { className?: string }): ReactElement {
  const userInfoResource = useService(UserInfoResource);
  const navigationTabsService = useService(NavigationTabsService);
  const navigationTabsSettingsService = useService(NavigationTabsSettingsService);
  const binding = useMemo(
    () => bindNavigationTabsBar(userInfoResource.onUserChange, navigationTabsService, navigationTabsSettingsService),
    [userInfoResource, navigationTabsService, navigationTabsSettingsService],
  );

  return <BoundNavigationTabsBar className={className} binding={binding} />;
}
