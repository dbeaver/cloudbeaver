/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionAuthProperties, ConnectionInfoResource, DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormState } from '../IConnectionFormState.js';
import { ConnectionFormOptionsPart } from './ConnectionFormOptionsPart.js';

export interface IConnectionFormOptionsDependencies {
  readonly driverCatalogBootstrap: DriverCatalogBootstrap;
  readonly projectInfoResource: ProjectInfoResource;
  readonly effects: EffectCompatibilityBootstrap;
  readonly connectionInfoResource: ConnectionInfoResource;
  readonly localizationService: LocalizationService;
  readonly commonDialogService: CommonDialogService;
  readonly notificationService: NotificationService;
  readonly connectionAuthProperties: ConnectionAuthProperties;
}

type CreateConnectionFormOptionsPart = (formState: IFormState<IConnectionFormState>) => ConnectionFormOptionsPart;

export const DATA_CONTEXT_CREATE_CONNECTION_FORM_OPTIONS_PART =
  createDataContext<CreateConnectionFormOptionsPart>('Create Connection Form Options Part');

export function createConnectionFormOptionsPart(
  formState: IFormState<IConnectionFormState>,
  dependencies: IConnectionFormOptionsDependencies,
): ConnectionFormOptionsPart {
  return new ConnectionFormOptionsPart(
    formState,
    dependencies.driverCatalogBootstrap,
    dependencies.projectInfoResource,
    dependencies.effects,
    dependencies.connectionInfoResource,
    dependencies.connectionAuthProperties,
    dependencies.localizationService,
    dependencies.commonDialogService,
    dependencies.notificationService,
  );
}
