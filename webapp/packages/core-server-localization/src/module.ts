/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Dependency, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { ServerLocalizationService } from './ServerLocalizationService.js';

class ServerLocalization extends Context.Service<ServerLocalization, Effect.Effect<ServerLocalizationService>>()(
  '@cloudbeaver/core-server-localization/ServerLocalization',
) {
  static readonly layer = Layer.effect(
    ServerLocalization,
    Effect.gen(function* makeServerLocalization() {
      const config = yield* ServerConfiguration;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ServerLocalizationService(config, localization)),
          service => Effect.sync(() => service.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-server-localization',
  effectLayer: ServerLocalization.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, Localization.layer))),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Dependency, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerLocalization)), App));
  },
});
