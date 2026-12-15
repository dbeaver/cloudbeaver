/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Loader } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { AIAdministrationPage, aiSettingsLoading } from './AIAdministrationPage.js';
import { AISettingsService } from './AISettingsService.js';

export const AIAdministrationMainTabPanel = observer(function AIAdministrationMainTabPanel() {
  const aiSettingsService = useService(AISettingsService);

  if (!aiSettingsService.formState) {
    return aiSettingsLoading;
  }

  return (
    <Loader suspense fallback={aiSettingsLoading}>
      <AIAdministrationPage formState={aiSettingsService.formState} />
    </Loader>
  );
});
