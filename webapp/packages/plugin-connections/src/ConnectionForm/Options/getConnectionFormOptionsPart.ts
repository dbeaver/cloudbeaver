/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import { ConnectionFormOptionsPart } from './ConnectionFormOptionsPart.js';
import {
  ConnectionInfoAuthPropertiesResource,
  ConnectionInfoCustomOptionsResource,
  ConnectionInfoProviderPropertiesResource,
  ConnectionInfoResource,
  DatabaseAuthModelsResource,
  DBDriverExpertSettingsResource,
  DBDriverResource,
} from '@cloudbeaver/core-connections';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { LocalizationService } from '@cloudbeaver/core-localization';
import type { IConnectionFormState } from '../IConnectionFormState.js';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';

const DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART = createDataContext<ConnectionFormOptionsPart>('Connection Form Options Part');

export function getConnectionFormOptionsPart(formState: IFormState<IConnectionFormState>): ConnectionFormOptionsPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART, context => {
    const di = context.get(DATA_CONTEXT_DI_PROVIDER)!;
    const dbDriverResource = di.getUnsafe(DBDriverResource);
    const projectInfoResource = di.getUnsafe(ProjectInfoResource);
    const databaseAuthModelsResource = di.getUnsafe(DatabaseAuthModelsResource);
    const connectionInfoResource = di.getUnsafe(ConnectionInfoResource);
    const localizationService = di.getUnsafe(LocalizationService);
    const commonDialogService = di.getUnsafe(CommonDialogService);
    const notificationService = di.getUnsafe(NotificationService);
    const connectionInfoAuthPropertiesResource = di.getUnsafe(ConnectionInfoAuthPropertiesResource);
    const connectionInfoCustomOptionsResource = di.getUnsafe(ConnectionInfoCustomOptionsResource);
    const connectionInfoProviderPropertiesResource = di.getUnsafe(ConnectionInfoProviderPropertiesResource);
    const dbDriverExpertSettingsResource = di.getUnsafe(DBDriverExpertSettingsResource);

    return new ConnectionFormOptionsPart(
      formState,
      dbDriverResource,
      projectInfoResource,
      databaseAuthModelsResource,
      connectionInfoResource,
      connectionInfoAuthPropertiesResource,
      connectionInfoCustomOptionsResource,
      connectionInfoProviderPropertiesResource,
      localizationService,
      commonDialogService,
      notificationService,
      dbDriverExpertSettingsResource,
    );
  });
}
