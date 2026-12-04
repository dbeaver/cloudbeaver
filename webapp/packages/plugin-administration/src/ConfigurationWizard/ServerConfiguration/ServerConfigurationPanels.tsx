/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationFormLoading, AdministrationLoadingStatus } from '@cloudbeaver/core-administration/loading';
import { useService } from '@cloudbeaver/core-di';
import { useTabsState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import { ServerConfigurationPanelList } from './ServerConfigurationPanelList.js';

export function ServerConfigurationPanels({ part }: { part: ServerConfigurationFormPart }): React.JSX.Element {
  const selected = useTabsState('selectedId') ?? 'info';
  const serverConfigurationFormService = useService(ServerConfigurationFormService);
  const fallback = serverConfigurationFormService.parts.getTabInfo(selected)?.options?.getLoadingSlot() ?? <AdministrationLoadingStatus />;

  return (
    <AdministrationFormLoading fallback={fallback}>
      <ServerConfigurationPanelList fallback={fallback} part={part} />
    </AdministrationFormLoading>
  );
}
