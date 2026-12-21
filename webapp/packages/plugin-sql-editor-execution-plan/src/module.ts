/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductTransport } from '@cloudbeaver/core-sdk/module';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { acquireSqlWorkspace } from '@cloudbeaver/plugin-sql-editor/module';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';

import { registerLocale } from './LocaleService.js';
import { SqlExecutionPlanMenuBootstrap } from './SqlExecutionPlanMenuBootstrap.js';
import { SqlExecutionPlanResultBootstrap } from './SqlExecutionPlanResultBootstrap.js';
import { SqlExecutionPlanService } from './SqlExecutionPlanService.js';
import { SqlExecutionPlanViewBootstrap } from './SqlExecutionPlanViewBootstrap.js';
import { SqlExecutionPlanViewService } from './SqlExecutionPlanViewService.js';

class PlanEditor extends Context.Service<PlanEditor, ReturnType<typeof acquireSqlWorkspace>>()('cloudbeaver/PlanEditor') {}

class ExecutionPlans extends Context.Service<ExecutionPlans>()('cloudbeaver/ExecutionPlans', {
  make: Effect.gen(function* acquirePlans() {
    const { view, notifications, registration } = yield* ProductUI;
    const { tasks } = yield* ProductSession;
    const { execution } = yield* ProductConnections;
    const { graphql } = yield* ProductTransport;
    const { sources, editorView, resultTabs } = yield* PlanEditor;
    const plans = new SqlExecutionPlanService(graphql, notifications, tasks, execution, sources);
    const presentations = new SqlExecutionPlanViewService();
    const menu = new SqlExecutionPlanMenuBootstrap(view.menus, view.actions, view.bindings, editorView, plans);
    const results = yield* Effect.acquireRelease(
      Effect.sync(() => new SqlExecutionPlanResultBootstrap(resultTabs, plans)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return {
      plans,
      presentations,
      menu,
      results,
      bootstrap: new SqlExecutionPlanViewBootstrap(presentations),
      menuHook: { register: () => menu.register(binding => registerKeyBindingHandler(registration, binding)), load: () => menu.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireExecutionPlans(services?: ApplicationServices): ExecutionPlans['Service'] | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(PlanEditor, acquireSqlWorkspace(services)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductTransport, Context.getUnsafe(services, ProductTransport)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
  );

  return Context.get(ui.registration.acquire(ExecutionPlans.layer, inputs), ExecutionPlans);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-execution-plan',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireExecutionPlans(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(SqlExecutionPlanService, value(owned.plans))
        .addTransient(SqlExecutionPlanViewService, value(owned.presentations))
        .addTransient(SqlExecutionPlanViewBootstrap, value(owned.bootstrap))
        .addTransient(SqlExecutionPlanMenuBootstrap, value(owned.menu))
        .addTransient(SqlExecutionPlanResultBootstrap, value(owned.results));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(() => owned.menuHook);
      registerBootstrapSlot(() => owned.results);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, SqlExecutionPlanViewBootstrap)
        .addSingleton(Bootstrap, SqlExecutionPlanMenuBootstrap)
        .addSingleton(Bootstrap, SqlExecutionPlanResultBootstrap);
    }

    serviceCollection.addSingleton(SqlExecutionPlanService).addSingleton(SqlExecutionPlanViewService);
  },
});
