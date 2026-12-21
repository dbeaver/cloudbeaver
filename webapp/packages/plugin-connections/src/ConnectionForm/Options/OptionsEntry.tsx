/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { usePermission } from '@cloudbeaver/core-blocks';
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { BoundOptions } from './BoundOptions.js';
import { connectionDraft } from '../ConnectionFormState.js';

export const OptionsEntry: TabContainerPanelComponent<IConnectionFormProps> = observer(function OptionsEntry({ formState }) {
  const isAdmin = usePermission(EAdminPermission.admin);
  const { service } = connectionDraft(formState);

  return (
    <BoundOptions
      formState={formState}
      isAdmin={isAdmin}
      mainPropertiesContainer={service.mainPropertiesContainer}
      authModelTranslation={service.inputs.localizationService}
      projectSharingReader={service.inputs.projectInfoResource}
    />
  );
});
