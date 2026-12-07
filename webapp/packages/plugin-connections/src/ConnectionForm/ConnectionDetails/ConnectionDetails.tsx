/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useTranslate } from '@cloudbeaver/core-blocks';
import { useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING } from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundConnectionDetails } from './BoundConnectionDetails.js';
import { ConnectionDetailsCompatibility } from './ConnectionDetailsCompatibility.js';

export const ConnectionDetails: TabContainerPanelComponent<IConnectionFormProps> = observer(function ConnectionDetails({ formState }) {
  const translate = useTranslate();
  const provider = useCurrentServiceProvider();
  const binding = formState.dataContext.get(DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING);

  if (binding && binding.provider === provider) {
    return (
      <BoundConnectionDetails
        formState={formState}
        translate={translate}
        connectionContainer={binding.connectionContainer}
        connectionTypeTranslation={binding.selectLabelTranslation}
        connectionMetadataReader={binding.connectionMetadataReader}
      />
    );
  }

  return <ConnectionDetailsCompatibility formState={formState} translate={translate} />;
});
