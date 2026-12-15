/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationFormSkeleton } from '@cloudbeaver/core-administration';
import { Loader, useAutoLoad } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { TabPanelList, useTabsState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';

export const ServerConfigurationPanels = observer(function ServerConfigurationPanels({ part }: { part: ServerConfigurationFormPart }) {
  const selected = useTabsState('selectedId') ?? 'info';
  const serverConfigurationFormService = useService(ServerConfigurationFormService);

  useAutoLoad(ServerConfigurationPanels, part.promise ? [] : part);

  function getLoadingSlot(tabId: string): React.ReactNode {
    return serverConfigurationFormService.parts.getTabInfo(tabId)?.options?.getLoadingSlot() ?? <AdministrationFormSkeleton />;
  }

  return (
    <Loader loading={!part.isLoaded() && !part.isError()} fallback={getLoadingSlot(selected)}>
      <TabPanelList getLoadingSlot={getLoadingSlot} contents />
    </Loader>
  );
});
