/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { connectionDraft } from '../ConnectionFormState.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundAdvancedSettings } from './BoundAdvancedSettings.js';

export const AdvancedSettings: TabContainerPanelComponent<IConnectionFormProps> = observer(function AdvancedSettings({ formState }) {
  const { service } = connectionDraft(formState);
  return <BoundAdvancedSettings formState={formState} providerPropertiesContainer={service.providerPropertiesContainer} />;
});
