/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { AppScreenAreas, type AppScreenService } from '@cloudbeaver/core-app';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';

import { NavigationTabPreferences, type NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';

const NavigationTabsBar = importLazyComponent(() => import('./NavigationTabs/NavigationTabsBar/index.js').then(m => m.NavigationTabsBar));

export class PluginBootstrap extends Bootstrap {
  constructor(
    private readonly appScreenService: AppScreenService,
    private readonly navigationTabsSettingsService: NavigationTabsSettingsService,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    this.appScreenService.rightAreaTop.add(NavigationTabsBar);
    this.navigationTabsSettingsService.registerSettingsUI();
  }
}

export class NavigationTabsStartup extends Context.Service<NavigationTabsStartup, Effect.Effect<PluginBootstrap>>()(
  '@cloudbeaver/plugin-navigation-tabs/NavigationTabsStartup',
) {
  static readonly layer = Layer.effect(
    NavigationTabsStartup,
    Effect.gen(function* makeNavigationTabsStartup() {
      const areas = yield* AppScreenAreas;
      const preferences = yield* NavigationTabPreferences;

      return yield* Effect.cached(Effect.map(preferences, settings => new PluginBootstrap(areas, settings)));
    }),
  );
}
