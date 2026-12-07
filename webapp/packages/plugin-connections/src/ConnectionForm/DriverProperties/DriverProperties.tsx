/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING } from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundDriverProperties } from './BoundDriverProperties.js';
import { DriverPropertiesCompatibility } from './DriverPropertiesCompatibility.js';
import { useDriverPropertiesPanelContext } from './useDriverPropertiesPanel.js';

export const DriverProperties: TabContainerPanelComponent<IConnectionFormProps> = observer(function DriverProperties({ tabId, formState }) {
  const context = useDriverPropertiesPanelContext(tabId, formState);
  const provider = useCurrentServiceProvider();
  const binding = formState.dataContext.get(DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING);

  if (binding && binding.provider === provider) {
    return <BoundDriverProperties context={context} reader={binding.driverPropertiesReader} />;
  }

  return <DriverPropertiesCompatibility context={context} />;
});
