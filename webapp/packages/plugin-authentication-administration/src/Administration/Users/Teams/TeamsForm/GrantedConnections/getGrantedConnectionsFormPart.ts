/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import { GrantedConnectionsFormPart } from './GrantedConnectionsFormPart.js';

const DATA_CONTEXT_TEAM_FORM_CONNECTION_ACCESS_PART = createDataContext<GrantedConnectionsFormPart>('Team Form Connection Access Part');

export function getGrantedConnectionsFormPart(formState: IFormState<ITeamFormState>): GrantedConnectionsFormPart {
  return formState.getPart(DATA_CONTEXT_TEAM_FORM_CONNECTION_ACCESS_PART, context => {
    const di = context.get(DATA_CONTEXT_DI_PROVIDER)!;
    const projectInfoResource = di.getService(ProjectInfoResource);
    const effects = di.getService(EffectCompatibilityBootstrap);
    const connectionInfoResource = di.getService(ConnectionInfoResource);

    return new GrantedConnectionsFormPart(formState, projectInfoResource, effects, connectionInfoResource);
  });
}
