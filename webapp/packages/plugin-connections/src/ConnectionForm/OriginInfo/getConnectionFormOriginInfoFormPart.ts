/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConnectionAuthProperties, DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormState } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import {
  DATA_CONTEXT_RESOLVE_CONNECTION_FORM_ORIGIN_INFO_DEPENDENCIES,
  type IConnectionFormOriginInfoDependencies,
} from './connectionFormOriginInfoDependencies.js';
import { ConnectionFormOriginInfoFormPart } from './ConnectionFormOriginInfoFormPart.js';

const DATA_CONTEXT_CONNECTION_FORM_ORIGIN_INFO_FORM_PART = createDataContext<ConnectionFormOriginInfoFormPart>(
  'Connection Form Origin Info Form Part',
);

export function getConnectionFormOriginInfoFormPart(formState: IFormState<IConnectionFormState>): ConnectionFormOriginInfoFormPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_ORIGIN_INFO_FORM_PART, context => {
    const resolve = context.get(DATA_CONTEXT_RESOLVE_CONNECTION_FORM_ORIGIN_INFO_DEPENDENCIES);
    const { userInfoResource, effects, connectionAuthProperties, driverCatalogBootstrap, localizationService } = resolve
      ? resolve()
      : resolveLegacyDependencies(context.get(DATA_CONTEXT_DI_PROVIDER)!);

    const optionsPart = getConnectionFormOptionsPart(formState);

    return new ConnectionFormOriginInfoFormPart(
      formState,
      userInfoResource,
      effects,
      connectionAuthProperties,
      driverCatalogBootstrap,
      localizationService,
      optionsPart,
    );
  });
}

function resolveLegacyDependencies(provider: IServiceProvider): IConnectionFormOriginInfoDependencies {
  return {
    userInfoResource: provider.getService(UserInfoResource),
    effects: provider.getService(EffectCompatibilityBootstrap),
    connectionAuthProperties: provider.getService(ConnectionAuthProperties),
    driverCatalogBootstrap: provider.getService(DriverCatalogBootstrap),
    localizationService: provider.getService(LocalizationService),
  };
}
