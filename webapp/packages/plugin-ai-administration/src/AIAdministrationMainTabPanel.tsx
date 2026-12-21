/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { AIAdministrationPage } from './AIAdministrationPage.js';
import { AISettingsService } from './AISettingsService.js';

export function AIAdministrationMainTabPanel(): React.JSX.Element | null {
  const aiSettingsService = useService(AISettingsService);
  const formState = useSyncExternalStore(aiSettingsService.subscribe, aiSettingsService.getSnapshot);

  if (!formState) {
    return null;
  }

  return <AIAdministrationPage formState={formState} />;
}
