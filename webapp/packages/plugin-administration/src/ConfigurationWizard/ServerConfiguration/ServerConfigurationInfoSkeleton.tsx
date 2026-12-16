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
import { ServerConfigurationService } from './ServerConfigurationService.js';

export const ServerConfigurationInfoSkeleton = observer(function ServerConfigurationInfoSkeleton() {
  const serverConfigurationService = useService(ServerConfigurationService);

  return (
    <AdministrationLoadingStatus className="tw:shrink-0">
      <fieldset
        className="tw:m-0 tw:min-w-0 tw:border-0 tw:p-0 tw:[&_input]:text-transparent! tw:[&_textarea]:text-transparent! tw:[&_input:not([type=checkbox])]:bg-(--theme-background)! tw:[&_textarea]:bg-(--theme-background)!"
        aria-hidden="true"
        disabled
        inert
      >
        <ServerConfigurationInfoFields serverConfig={{ supportedHosts: '' }}>
          {serverConfigurationService.serverInfoContainer.get().map(({ id, getLoadingSlot }) => (
            <Fragment key={id}>{getLoadingSlot?.()}</Fragment>
          ))}
        </ServerConfigurationInfoFields>
      </fieldset>
    </AdministrationLoadingStatus>
  );
});
