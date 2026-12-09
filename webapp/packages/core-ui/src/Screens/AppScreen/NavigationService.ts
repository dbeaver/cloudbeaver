/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { ApplicationRouter, type RouterService } from '@cloudbeaver/core-routing';

export class NavigationService {
  readonly navigationTask: IExecutor<any>;

  constructor(routerService: RouterService) {
    this.navigationTask = new Executor();
    routerService.transitionTask.before(this.navigationTask);
  }
}

export class AppNavigation extends Context.Service<AppNavigation, { readonly service: Effect.Effect<NavigationService> }>()(
  '@cloudbeaver/core-ui/AppNavigation',
) {
  static readonly layer = Layer.effect(
    AppNavigation,
    Effect.gen(function* makeAppNavigation() {
      const applicationRouter = yield* ApplicationRouter;
      const scope = yield* Effect.scope;
      const service = yield* Effect.cached(
        Effect.flatMap(applicationRouter.service, router =>
          Effect.acquireRelease(
            Effect.sync(() => new NavigationService(router)),
            navigation => Effect.sync(() => router.transitionTask.removeBefore(navigation.navigationTask)),
          ),
        ).pipe(Scope.provide(scope)),
      );

      return AppNavigation.of({ service });
    }),
  );
}
