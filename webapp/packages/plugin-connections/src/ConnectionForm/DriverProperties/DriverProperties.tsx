/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundDriverProperties } from './BoundDriverProperties.js';
import { useDriverPropertiesPanelContext } from './useDriverPropertiesPanel.js';

export const DriverProperties: TabContainerPanelComponent<IConnectionFormProps> = observer(function DriverProperties({ tabId, formState }) {
  const context = useDriverPropertiesPanelContext(tabId, formState);
  return <BoundDriverProperties context={context} />;
});
