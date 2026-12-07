/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useServerConfig } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';

import { ConnectionFormService } from '../ConnectionFormService.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { Options } from './Options.js';

interface IOptionsCompatibilityProps {
  formState: IConnectionFormProps['formState'];
  isAdmin: boolean;
}

export const OptionsCompatibility = observer<IOptionsCompatibilityProps>(function OptionsCompatibility({ formState, isAdmin }) {
  const connectionFormService = useService(ConnectionFormService);
  const serverConfigResource = useServerConfig();
  const projectInfoResource = useService(ProjectInfoResource);

  return (
    <Options
      formState={formState}
      isAdmin={isAdmin}
      mainPropertiesContainer={connectionFormService.mainPropertiesContainer}
      serverConfigResource={serverConfigResource}
      projectSharingReader={projectInfoResource}
    />
  );
});
