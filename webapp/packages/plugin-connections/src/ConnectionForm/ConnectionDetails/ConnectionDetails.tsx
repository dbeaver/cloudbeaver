/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useTranslate } from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { connectionDraft } from '../ConnectionFormState.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundConnectionDetails } from './BoundConnectionDetails.js';

export const ConnectionDetails: TabContainerPanelComponent<IConnectionFormProps> = observer(function ConnectionDetails({ formState }) {
  const translate = useTranslate();
  const { service } = connectionDraft(formState);

  return (
    <BoundConnectionDetails
      formState={formState}
      translate={translate}
      connectionContainer={service.connectionContainer}
      connectionTypeTranslation={service.inputs.localizationService}
    />
  );
});
