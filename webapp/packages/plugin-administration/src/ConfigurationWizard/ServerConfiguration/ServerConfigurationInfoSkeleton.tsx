/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { useService } from '@cloudbeaver/core-di';

import { ServerConfigurationInfoFields } from './Form/ServerConfigurationInfoFields.js';
import { ServerConfigurationInfoLayout } from './ServerConfigurationInfoLayout.js';
import { ServerConfigurationService } from './ServerConfigurationService.js';

export const ServerConfigurationInfoSkeleton = observer(function ServerConfigurationInfoSkeleton() {
  const serverConfigurationService = useService(ServerConfigurationService);

  return (
    <ServerConfigurationInfoLayout>
      <AdministrationLoadingStatus className="tw:relative">
        <AdministrationSkeleton className="tw:absolute tw:inset-0 tw:rounded-xl" />
        <div className="tw:invisible" inert>
          <ServerConfigurationInfoFields>
            {serverConfigurationService.serverInfoContainer.get().map(({ id, getLoadingSlot }) => (
              <Fragment key={id}>{getLoadingSlot?.()}</Fragment>
            ))}
          </ServerConfigurationInfoFields>
        </div>
      </AdministrationLoadingStatus>
    </ServerConfigurationInfoLayout>
  );
});
