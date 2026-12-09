/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionExecutionContexts } from '@cloudbeaver/core-connections';
import { connectionExecutionContextsLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { AsyncTasks } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { Actions, KeyBindings, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { SqlDataSources, SqlEditorActiveView, SqlResultTabRegistry } from '@cloudbeaver/plugin-sql-editor';
import { sqlEditorActiveViewLayer, sqlEditorServicesLayer } from '@cloudbeaver/plugin-sql-editor/module';

import { LocaleService } from './LocaleService.js';
import { SqlExecutionPlanMenuBootstrap } from './SqlExecutionPlanMenuBootstrap.js';
import { SqlExecutionPlanResultBootstrap } from './SqlExecutionPlanResultBootstrap.js';
import { SqlExecutionPlanService } from './SqlExecutionPlanService.js';
import { SqlExecutionPlanViewBootstrap } from './SqlExecutionPlanViewBootstrap.js';
import { SqlExecutionPlanViews, SqlExecutionPlanViewService } from './SqlExecutionPlanViewService.js';

export class SqlExecutionPlans extends Context.Service<SqlExecutionPlans, Effect.Effect<SqlExecutionPlanService>>()(
  '@cloudbeaver/plugin-sql-editor-execution-plan/SqlExecutionPlans',
) {
  static readonly layer = Layer.effect(
    SqlExecutionPlans,
    Effect.gen(function* makeSqlExecutionPlans() {
      const graphQL = yield* GraphQLTransport;
      const notifications = yield* Notifications;
      const tasks = yield* AsyncTasks;
      const contexts = yield* ConnectionExecutionContexts;
      const sources = yield* SqlDataSources;

      return yield* Effect.cached(Effect.gen(function* makeSqlExecutionPlanService() {
        const notificationService = yield* notifications.service;
        const executionContexts = yield* contexts.service;
        return new SqlExecutionPlanService(graphQL, notificationService, tasks.legacy, executionContexts, sources);
      }));
    }),
  );
}

export const sqlExecutionPlansLayer = SqlExecutionPlans.layer.pipe(
  Layer.provide(Layer.mergeAll(coreRootLayer, notificationsLayer, connectionExecutionContextsLayer, SqlDataSources.layer)),
);

class SqlExecutionPlanStartup extends Context.Service<SqlExecutionPlanStartup, {
  readonly locale: LocaleService;
  readonly view: SqlExecutionPlanViewBootstrap;
  readonly menu: Effect.Effect<SqlExecutionPlanMenuBootstrap>;
  readonly result: Effect.Effect<SqlExecutionPlanResultBootstrap>;
}>()('@cloudbeaver/plugin-sql-editor-execution-plan/SqlExecutionPlanStartup') {
  static readonly layer = Layer.effect(
    SqlExecutionPlanStartup,
    Effect.gen(function* makeSqlExecutionPlanStartup() {
      const localization = yield* Localization;
      const views = yield* SqlExecutionPlanViews;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const bindings = yield* KeyBindings;
      const activeView = yield* SqlEditorActiveView;
      const plans = yield* SqlExecutionPlans;
      const results = yield* SqlResultTabRegistry;
      const scope = yield* Effect.scope;

      return SqlExecutionPlanStartup.of({
        locale: new LocaleService(localization),
        view: new SqlExecutionPlanViewBootstrap(views),
        menu: yield* Effect.cached(Effect.gen(function* makeExecutionPlanMenu() {
          const view = yield* activeView;
          const service = yield* plans;
          return new SqlExecutionPlanMenuBootstrap(menus, actions, bindings, view, service);
        })),
        result: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeExecutionPlanResult() {
            const tabs = yield* results.service;
            const service = yield* plans;
            return new SqlExecutionPlanResultBootstrap(tabs, service);
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-execution-plan',
  effectLayer: SqlExecutionPlanStartup.layer.pipe(
    Layer.provideMerge(Layer.merge(sqlExecutionPlansLayer, SqlExecutionPlanViews.layer)),
    Layer.provide(Layer.mergeAll(Localization.layer, actionsAndMenusLayer, sqlEditorActiveViewLayer, sqlEditorServicesLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlExecutionPlanStartup).locale, App))
      .addSingleton(SqlExecutionPlanService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlExecutionPlans)), App))
      .addSingleton(SqlExecutionPlanViewService, factory(app => app.getEffectService(SqlExecutionPlanViews), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlExecutionPlanStartup).view, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlExecutionPlanStartup).menu), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlExecutionPlanStartup).result), App));
  },
});
