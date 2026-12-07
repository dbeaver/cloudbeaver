/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AppScreenService, useBoundShellMenuBinding } from '@cloudbeaver/core-app';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { createElement, useMemo, type ReactElement } from 'react';

import type { bindNavigationTabsBar } from './NavigationTabs/NavigationTabsBar/navigationTabsBarBinding.js';

const LegacyNavigationTabsBar = importLazyComponent(() => import('./NavigationTabs/NavigationTabsBar/index.js').then(m => m.NavigationTabsBar));
type ResolveTabsBarInputs = () => Parameters<typeof bindNavigationTabsBar>;

@injectable(() => [AppScreenService, NavigationTabsSettingsService])
export class PluginBootstrap extends Bootstrap {
  constructor(
    private readonly appScreenService: AppScreenService,
    private readonly navigationTabsSettingsService: NavigationTabsSettingsService,
    private readonly resolveTabsBarInputs?: ResolveTabsBarInputs,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    const resolveInputs = this.resolveTabsBarInputs;
    const Bar = resolveInputs
      ? importLazyComponent(async () => {
          const [{ BoundNavigationTabsBar }, { bindNavigationTabsBar }] = await Promise.all([
            import('./NavigationTabs/NavigationTabsBar/BoundNavigationTabsBar.js'),
            import('./NavigationTabs/NavigationTabsBar/navigationTabsBarBinding.js'),
          ]);

          return function MountedNavigationTabsBar(): ReactElement {
            const binding = useMemo(() => bindNavigationTabsBar(...resolveInputs()), []);
            const menuBinding = useBoundShellMenuBinding();

            return createElement(BoundNavigationTabsBar, { binding, menuBinding });
          };
        })
      : LegacyNavigationTabsBar;

    this.appScreenService.rightAreaTop.add(Bar);
    this.navigationTabsSettingsService.registerSettingsUI();
  }
}
