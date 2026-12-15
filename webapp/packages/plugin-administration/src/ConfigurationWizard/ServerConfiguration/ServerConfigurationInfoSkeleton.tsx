/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';

import { AdministrationLoadingStatus } from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';

import { ServerConfigurationInfoFields } from './Form/ServerConfigurationInfoFields.js';
import { ServerConfigurationInfoLayout } from './ServerConfigurationInfoLayout.js';
import { ServerConfigurationService } from './ServerConfigurationService.js';

export const ServerConfigurationInfoSkeleton = observer(function ServerConfigurationInfoSkeleton() {
  const serverConfigurationService = useService(ServerConfigurationService);

  return (
    <ServerConfigurationInfoLayout>
      <AdministrationLoadingStatus>
        <div
          className="tw:[&_input]:text-transparent! tw:[&_textarea]:text-transparent! tw:[&_input:not([type=checkbox])]:bg-(--theme-background)! tw:[&_textarea]:bg-(--theme-background)!"
          aria-hidden="true"
          inert
        >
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
