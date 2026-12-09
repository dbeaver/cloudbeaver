/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeCatalog } from '@cloudbeaver/core-navigation-tree';
import { navigationTreeLayer } from '@cloudbeaver/core-navigation-tree/module';
import { AsyncTasks } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { SqlGeneratorsBootstrap } from './SqlGenerators/SqlGeneratorsBootstrap.js';
import { SqlGeneratorsResource } from './SqlGenerators/SqlGeneratorsResource.js';
import { SqlGenerationService } from './SqlGenerators/SqlGenerationService.js';
import { ScriptPreviewService } from './ScriptPreview/ScriptPreviewService.js';
import { LocaleService } from './LocaleService.js';
import { GeneratorMenuBootstrap } from './GeneratorMenuBootstrap.js';

export class SqlGeneratorCatalog extends Context.Service<SqlGeneratorCatalog, Effect.Effect<SqlGeneratorsResource>>()(
  '@cloudbeaver/plugin-sql-generator/SqlGeneratorCatalog',
) {
  static readonly layer = Layer.effect(
    SqlGeneratorCatalog,
    Effect.gen(function* makeSqlGeneratorCatalog() {
      const graphQL = yield* GraphQLTransport;
      const tasks = yield* AsyncTasks;
      const nodes = yield* NavNodeCatalog;
      const scope = yield* Effect.scope;
      return yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new SqlGeneratorsResource(graphQL, tasks.legacy, nodes)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));
    }),
  );
}

export const sqlGeneratorCatalogLayer = SqlGeneratorCatalog.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, navigationTreeLayer)));

export class SqlGeneratorStartup extends Context.Service<SqlGeneratorStartup, {
  readonly menu: Effect.Effect<GeneratorMenuBootstrap>;
  readonly generators: Effect.Effect<SqlGeneratorsBootstrap>;
  readonly locale: LocaleService;
  readonly generation: Effect.Effect<SqlGenerationService>;
  readonly preview: Effect.Effect<ScriptPreviewService>;
}>()('@cloudbeaver/plugin-sql-generator/SqlGeneratorStartup') {
  static readonly layer = Layer.effect(
    SqlGeneratorStartup,
    Effect.gen(function* makeSqlGeneratorStartup() {
      const graphQL = yield* GraphQLTransport;
      const dialogs = yield* CommonDialogs;
      const notifications = yield* Notifications;
      const catalog = yield* SqlGeneratorCatalog;
      const nodes = yield* NavNodeCatalog;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const localization = yield* Localization;
      const generation = yield* Effect.cached(Effect.map(notifications.service, service => new SqlGenerationService(dialogs, service)));
      const preview = yield* Effect.cached(Effect.map(notifications.service, service => new ScriptPreviewService(graphQL, dialogs, service)));

      return SqlGeneratorStartup.of({
        menu: yield* Effect.cached(Effect.map(preview, service => new GeneratorMenuBootstrap(service, actions, menus))),
        generators: yield* Effect.cached(Effect.gen(function* makeSqlGeneratorsBootstrap() {
          const resource = yield* catalog;
          const service = yield* generation;
          return new SqlGeneratorsBootstrap(resource, service, menus, nodes);
        })),
        locale: new LocaleService(localization),
        generation,
        preview,
      });
    }),
  );
}

export const sqlGeneratorLayer = SqlGeneratorStartup.layer.pipe(
  Layer.provideMerge(sqlGeneratorCatalogLayer),
  Layer.provide(Layer.mergeAll(GraphQLTransport.layer, CommonDialogs.layer, notificationsLayer, navigationTreeLayer, actionsAndMenusLayer, Localization.layer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-generator',
  effectLayer: sqlGeneratorLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(SqlGeneratorsResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGeneratorStartup).menu), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGeneratorStartup).generators), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlGeneratorStartup).locale, App))
      .addSingleton(SqlGeneratorsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGeneratorCatalog)), App))
      .addSingleton(SqlGenerationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGeneratorStartup).generation), App))
      .addSingleton(ScriptPreviewService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlGeneratorStartup).preview), App));
  },
});
