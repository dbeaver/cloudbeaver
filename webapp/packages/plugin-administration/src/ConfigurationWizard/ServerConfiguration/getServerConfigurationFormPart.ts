/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { AuthProvidersResource, PasswordPolicyService } from '@cloudbeaver/core-authentication';
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import {
  DefaultNavigatorSettingsResource,
  PasswordPolicyResource,
  ProductInfoResource,
  ServerConfigResource,
  ServerSettingsService,
} from '@cloudbeaver/core-root';
import type { IFormState } from '@cloudbeaver/core-ui';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';

const DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART = createDataContext<ServerConfigurationFormPart>('Server Configuration form Part');

export function getServerConfigurationFormPart(formState: IFormState<null>): ServerConfigurationFormPart {
  return formState.getPart(DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART, context => {
    const di = context.get(DATA_CONTEXT_DI_PROVIDER)!;
    const administrationScreenService = di.getUnsafe(AdministrationScreenService);
    const serverConfigResource = di.getUnsafe(ServerConfigResource);
    const defaultNavigatorSettingsResource = di.getUnsafe(DefaultNavigatorSettingsResource);
    const productInfoResource = di.getUnsafe(ProductInfoResource);
    const authProvidersResource = di.getUnsafe(AuthProvidersResource);
    const passwordPolicyResource = di.getUnsafe(PasswordPolicyResource);
    const passwordPolicyService = di.getUnsafe(PasswordPolicyService);
    const localizationService = di.getUnsafe(LocalizationService);
    const serverSettingsService = di.getUnsafe(ServerSettingsService);

    return new ServerConfigurationFormPart(
      formState,
      administrationScreenService,
      serverConfigResource,
      productInfoResource,
      defaultNavigatorSettingsResource,
      authProvidersResource,
      passwordPolicyResource,
      passwordPolicyService,
      localizationService,
      serverSettingsService,
    );
  });
}
