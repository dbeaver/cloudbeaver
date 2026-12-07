/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import type { ConnectionAuthProperties, DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

export interface IConnectionFormOriginInfoDependencies {
  readonly userInfoResource: UserInfoResource;
  readonly effects: EffectCompatibilityBootstrap;
  readonly connectionAuthProperties: ConnectionAuthProperties;
  readonly driverCatalogBootstrap: DriverCatalogBootstrap;
  readonly localizationService: LocalizationService;
}

export const DATA_CONTEXT_RESOLVE_CONNECTION_FORM_ORIGIN_INFO_DEPENDENCIES = createDataContext<() => IConnectionFormOriginInfoDependencies>(
  'Resolve Connection Form Origin Info Dependencies',
);
