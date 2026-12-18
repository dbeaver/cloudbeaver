/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationFormSkeleton } from '@cloudbeaver/core-administration';
import { useAutoLoad } from '@cloudbeaver/core-blocks';
import { TabPanelList } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';

export const ServerConfigurationPanels = observer(function ServerConfigurationPanels({ part }: { part: ServerConfigurationFormPart }) {
  useAutoLoad(ServerConfigurationPanels, part);

  return <TabPanelList getLoadingSlot={() => <AdministrationFormSkeleton />} contents />;
});
