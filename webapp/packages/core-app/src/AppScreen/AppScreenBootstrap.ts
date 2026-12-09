/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { ApplicationScreens, type ScreenService } from '@cloudbeaver/core-routing';

import { AppScreenService } from './AppScreenService.js';
import { SkipNavigation, type SkipNavService } from './SkipNavService.js';

const AppScreen = importLazyComponent(() => import('./AppScreen.js').then(m => m.AppScreen));

export class AppScreenBootstrap extends Bootstrap {
  readonly activation: IExecutor;

  constructor(
    private readonly screenService: ScreenService,
    private readonly skipNavService: SkipNavService,
  ) {
    super();
    this.activation = new Executor();
  }

  override register(): void {
    this.screenService.create({
      name: AppScreenService.screenName,
      routes: [{ name: AppScreenService.screenName, path: '/' }],
      component: AppScreen,
      root: true,
      onActivate: async () => {
        await this.activation.execute();
      },
    });

    this.skipNavService.registerLinks();
  }
}

export class AppScreenStartup extends Context.Service<AppScreenStartup, Effect.Effect<AppScreenBootstrap>>()('@cloudbeaver/core-app/AppScreenStartup') {
  static readonly layer = Layer.effect(
    AppScreenStartup,
    Effect.gen(function* makeAppScreenStartup() {
      const screens = yield* ApplicationScreens;
      const skipNavigation = yield* SkipNavigation;

      return yield* Effect.cached(Effect.map(screens.service, service => new AppScreenBootstrap(service, skipNavigation)));
    }),
  );
}
