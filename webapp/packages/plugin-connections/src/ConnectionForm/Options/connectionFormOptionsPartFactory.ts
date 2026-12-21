/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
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
  readonly localizationService: LocalizationService;
  readonly commonDialogService: CommonDialogService;
  readonly notificationService: NotificationService;
}

export function createConnectionFormOptionsPart(
  formState: IFormState<IConnectionFormState>,
  dependencies: IConnectionFormOptionsDependencies,
): ConnectionFormOptionsPart {
  return new ConnectionFormOptionsPart(
    formState,
    dependencies.driverCatalogBootstrap,
    dependencies.projectInfoResource,
    dependencies.effects,
    dependencies.localizationService,
    dependencies.commonDialogService,
    dependencies.notificationService,
  );
}
