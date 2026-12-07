/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionAuthProperties, ConnectionInfoResource, DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormState } from '../IConnectionFormState.js';
import type { ConnectionFormOptionsPart } from './ConnectionFormOptionsPart.js';
import { createConnectionFormOptionsPart, DATA_CONTEXT_CREATE_CONNECTION_FORM_OPTIONS_PART } from './connectionFormOptionsPartFactory.js';

const DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART = createDataContext<ConnectionFormOptionsPart>('Connection Form Options Part');

export function getConnectionFormOptionsPart(formState: IFormState<IConnectionFormState>): ConnectionFormOptionsPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART, context => {
    const createPart = context.get(DATA_CONTEXT_CREATE_CONNECTION_FORM_OPTIONS_PART);

    if (createPart) {
      return createPart(formState);
    }

    const provider = context.get(DATA_CONTEXT_DI_PROVIDER)!;

    return createConnectionFormOptionsPart(formState, {
      driverCatalogBootstrap: provider.getService(DriverCatalogBootstrap),
      projectInfoResource: provider.getService(ProjectInfoResource),
      effects: provider.getService(EffectCompatibilityBootstrap),
      connectionInfoResource: provider.getService(ConnectionInfoResource),
      localizationService: provider.getService(LocalizationService),
      commonDialogService: provider.getService(CommonDialogService),
      notificationService: provider.getService(NotificationService),
      connectionAuthProperties: provider.getService(ConnectionAuthProperties),
    });
  });
}
