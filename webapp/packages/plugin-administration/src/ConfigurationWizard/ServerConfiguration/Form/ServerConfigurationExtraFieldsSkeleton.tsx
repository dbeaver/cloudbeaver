/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationScreenService, AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';

import { getServerConfigurationFormPart } from '../getServerConfigurationFormPart.js';
import { ServerConfigurationFormStateManager } from '../ServerConfigurationFormStateManager.js';
import { ServerConfigurationService } from '../ServerConfigurationService.js';

export const ServerConfigurationExtraFieldsSkeleton = observer(function ServerConfigurationExtraFieldsSkeleton() {
  const serverConfigurationService = useService(ServerConfigurationService);
  const { formState } = useService(ServerConfigurationFormStateManager);
  const administrationScreenService = useService(AdministrationScreenService);
  const fields = formState
    ? serverConfigurationService.serverInfoContainer.getDisplayed({
        formState,
        state: getServerConfigurationFormPart(formState).state,
        configurationWizard: administrationScreenService.isConfigurationMode,
      })
    : [];

  return fields.map(({ id }) => (
    <div key={id} className="tw:flex tw:h-[66px] tw:w-full tw:max-w-[390px] tw:flex-col tw:justify-between">
      <AdministrationSkeleton className="tw:mt-1 tw:h-4 tw:w-52 tw:max-w-full" />
      <AdministrationSkeleton className="tw:h-8 tw:w-full" />
    </div>
  ));
});
