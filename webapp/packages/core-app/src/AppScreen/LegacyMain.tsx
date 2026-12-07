/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { LeftBarPanelService, SideBarPanelService } from '@cloudbeaver/core-ui';
import type { ComponentProps, ReactElement } from 'react';

import { LegacyShellTheme } from './LegacyShellTheme.js';
import { Main } from './Main.js';

export function LegacyMain({ rightAreaSlot }: Pick<ComponentProps<typeof Main>, 'rightAreaSlot'>): ReactElement {
  const sideBarPanelService = useService(SideBarPanelService);
  const leftBarPanelService = useService(LeftBarPanelService);

  return (
    <LegacyShellTheme
      render={theme => (
        <Main
          theme={theme}
          rightAreaSlot={rightAreaSlot}
          bindSideBars={() => ({ rightTabs: sideBarPanelService.tabsContainer, leftTabs: leftBarPanelService.tabsContainer })}
        />
      )}
    />
  );
}
