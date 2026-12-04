/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { useAutoLoad } from '@cloudbeaver/core-blocks';
import { TabPanelList } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';

interface Props {
  part: ServerConfigurationFormPart;
  fallback: ReactNode;
  getLoadingSlot: (tabId: string) => ReactNode;
}

export const ServerConfigurationPanelList = observer<Props>(function ServerConfigurationPanelList({ part, fallback, getLoadingSlot }) {
  useAutoLoad(ServerConfigurationPanelList, part);

  if (!part.isLoaded() && !part.isError()) {
    return fallback;
  }

  return <TabPanelList getLoadingSlot={getLoadingSlot} contents />;
});
