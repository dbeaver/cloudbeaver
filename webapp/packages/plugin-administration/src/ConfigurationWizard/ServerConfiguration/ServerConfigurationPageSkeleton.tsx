/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationPageSkeleton } from '@cloudbeaver/core-administration/loading';

import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';

export function ServerConfigurationPageSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageSkeleton
      titleToken="administration_configuration_wizard_configuration"
      docLink={WEBSITE_LINKS.SERVER_CONFIGURATION_DOCUMENTATION_PAGE}
      navigationSlot={<div aria-hidden="true" className="tw:h-[45px]" />}
    >
      <ServerConfigurationInfoSkeleton />
    </AdministrationPageSkeleton>
  );
}
