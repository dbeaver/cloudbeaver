/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationFormLoading, AdministrationFormSkeleton } from '@cloudbeaver/core-administration/loading';
import { useService } from '@cloudbeaver/core-di';

import { AIProfileFormService } from './AIProfileFormService.js';
import { AIProfileFormPanel } from './AIProfileFormPanel.js';

export const AIProfileForm = observer(function AIProfileForm() {
  const aiProfileFormService = useService(AIProfileFormService);

  if (!aiProfileFormService.formState) {
    return null;
  }

  return (
    <AdministrationFormLoading fallback={<AdministrationFormSkeleton tabCount={1} fields={['input', 'input', 'input']} />}>
      <AIProfileFormPanel formState={aiProfileFormService.formState} />
    </AdministrationFormLoading>
  );
});
