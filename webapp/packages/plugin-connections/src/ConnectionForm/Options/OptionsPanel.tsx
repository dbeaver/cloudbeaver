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
import { BoundOptionsPanelView } from './BoundOptionsPanelView.js';
import { OptionsPanelCompatibility } from './OptionsPanelCompatibility.js';
import { OptionsPanelView } from './OptionsPanelView.js';

export const OptionsPanel: TabContainerPanelComponent<IConnectionFormProps> = observer(function OptionsPanel(props) {
  const provider = useCurrentServiceProvider();
  const binding = props.formState.dataContext.get(DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING);

  if (binding && binding.provider === provider) {
    if (binding.optionsAutoLoadExpiry) {
      return (
        <BoundOptionsPanelView
          panelProps={props}
          optionsPresentationContainer={binding.optionsPresentationContainer}
          expiry={binding.optionsAutoLoadExpiry}
        />
      );
    }

    return <OptionsPanelView panelProps={props} optionsPresentationContainer={binding.optionsPresentationContainer} />;
  }

  return <OptionsPanelCompatibility panelProps={props} />;
});
