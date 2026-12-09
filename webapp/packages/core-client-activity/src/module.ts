/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, AppRuntime, factory, type IModule, ModuleRegistry } from '@cloudbeaver/core-di';

import { ClientActivity } from './ClientActivity.js';
import { ClientActivityService } from './ClientActivityService.js';

class ClientActivityAccess extends Context.Service<ClientActivityAccess, Effect.Effect<ClientActivityService>>()(
  '@cloudbeaver/core-client-activity/ClientActivityAccess',
) {
  static readonly layer = Layer.effect(
    ClientActivityAccess,
    Effect.gen(function* makeClientActivityAccess() {
      const runtime = yield* AppRuntime;
      const activity = yield* ClientActivity;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ClientActivityService(runtime, activity, scope)),
          service => Effect.sync(() => service[Symbol.dispose]()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

const activityModule: IModule = {
  name: '@cloudbeaver/core-client-activity',
  effectLayer: ClientActivityAccess.layer.pipe(Layer.provideMerge(ClientActivity.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(
      ClientActivityService,
      factory(app => app.getEffectRuntime().runSync(app.getEffectService(ClientActivityAccess)), App),
    );
  },
};

export default ModuleRegistry.add(activityModule);
