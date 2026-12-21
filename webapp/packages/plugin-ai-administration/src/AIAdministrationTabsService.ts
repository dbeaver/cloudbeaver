/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IAdministrationItem } from '@cloudbeaver/core-administration';
import { injectable } from '@cloudbeaver/core-di';
import { TabsContainer } from '@cloudbeaver/core-ui';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { EAIAdministrationSub } from './AIAdministrationNavigationService.js';

const AIAdministrationMainTabPanel = importLazyComponent(() =>
  import('./AIAdministrationMainTabPanel.js').then(module => module.AIAdministrationMainTabPanel),
);

@injectable()
export class AIAdministrationTabsService {
  readonly tabsContainer: TabsContainer;

  constructor() {
    this.tabsContainer = new TabsContainer('AI Administration');
  }

  register(administrationItem: IAdministrationItem): void {
    this.tabsContainer.add({
      key: EAIAdministrationSub.Settings,
      name: 'ui_settings',
      order: 1,
      panel: () => AIAdministrationMainTabPanel,
    });

    administrationItem.sub.push({ name: EAIAdministrationSub.Settings });
  }
}
