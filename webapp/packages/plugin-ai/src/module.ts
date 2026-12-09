/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { ServerConfiguration, WorkspaceConfigurationEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';

import { AiEnginesResource } from './AiEnginesResource.js';
import { AISettingsResource } from './AISettingsResource.js';

export class AICatalog extends Context.Service<AICatalog, {
  readonly engines: Effect.Effect<AiEnginesResource>;
  readonly settings: Effect.Effect<AISettingsResource>;
}>()('@cloudbeaver/plugin-ai/AICatalog') {
  static readonly layer = Layer.effect(
    AICatalog,
    Effect.gen(function* makeAICatalog() {
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;
      const events = yield* WorkspaceConfigurationEvents;
      const scope = yield* Effect.scope;

      return AICatalog.of({
        engines: yield* Effect.cached(Effect.acquireRelease(
          Effect.sync(() => new AiEnginesResource(graphQL, config)),
          engines => Effect.sync(engines.releaseListeners),
        ).pipe(Scope.provide(scope))),
        settings: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.sync(() => new AISettingsResource(graphQL, config, events)),
            settings => Effect.sync(() => settings.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export const aiCatalogLayer = AICatalog.layer.pipe(Layer.provide(coreRootLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai',
  effectLayer: aiCatalogLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(AiEnginesResource))
      .addSingleton(Dependency, proxy(AISettingsResource))
      .addSingleton(AiEnginesResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AICatalog).engines), App))
      .addSingleton(AISettingsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AICatalog).settings), App));
  },
});
