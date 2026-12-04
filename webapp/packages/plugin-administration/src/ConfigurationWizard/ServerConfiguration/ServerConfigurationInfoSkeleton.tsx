/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus } from '@cloudbeaver/core-administration/loading';

import { ServerConfigurationInfoFields } from './Form/ServerConfigurationInfoFields.js';
import { ServerConfigurationInfoLayout } from './ServerConfigurationInfoLayout.js';

export function ServerConfigurationInfoSkeleton(): React.JSX.Element {
  return (
    <ServerConfigurationInfoLayout>
      <AdministrationLoadingStatus>
        <div inert>
          <ServerConfigurationInfoFields />
        </div>
      </AdministrationLoadingStatus>
    </ServerConfigurationInfoLayout>
  );
}
