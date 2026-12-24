/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { NavFiltersFormService } from './NavFiltersFormService.js';
import { NavFiltersMenuService } from './NavFiltersMenuService.js';
import { NavFiltersResetService } from './NavFiltersResetService.js';

const NavFiltersTab = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersTab.js').then(m => m.NavFiltersTab));
const NavFiltersPanel = importLazyComponent(() => import('./NavigationTreeFiltersDialog/NavFiltersPanel.js').then(m => m.NavFiltersPanel));

@injectable(() => [NavFiltersFormService, NavFiltersMenuService, NavFiltersResetService])
export class NavigationTreeFiltersBootstrap extends Bootstrap {
  constructor(
    private readonly navFiltersFormService: NavFiltersFormService,
    private readonly navFiltersMenuService: NavFiltersMenuService,
    private readonly navFiltersResetService: NavFiltersResetService,
  ) {
    super();
  }

  override register(): void {
    this.navFiltersFormService.parts.add({
      key: 'user',
      name: 'plugin_navigation_tree_filters_user',
      tab: () => NavFiltersTab,
      panel: () => NavFiltersPanel,
    });

    this.navFiltersFormService.parts.add({
      key: 'allUsers',
      name: 'plugin_navigation_tree_filters_all_users',
      tab: () => NavFiltersTab,
      panel: () => NavFiltersPanel,
      isHidden: (_, context) => !context?.filtersByScope['allUsers'],
    });

    this.navFiltersMenuService.register();
    this.navFiltersResetService.register();
  }
}
