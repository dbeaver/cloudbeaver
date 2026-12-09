/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { AsyncTaskEvents, AsyncTasks } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { LocaleService } from './LocaleService.js';
import { SqlQueryAsyncTaskConfirmationBootstrap } from './SqlQueryAsyncTaskConfirmationBootstrap.js';

class SqlTaskConfirmationStartup extends Context.Service<SqlTaskConfirmationStartup, {
  readonly confirmation: Effect.Effect<SqlQueryAsyncTaskConfirmationBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-sql-async-task-confirmation/SqlTaskConfirmationStartup') {
  static readonly layer = Layer.effect(
    SqlTaskConfirmationStartup,
    Effect.gen(function* makeSqlTaskConfirmationStartup() {
      const tasks = yield* AsyncTasks;
      const dialogs = yield* CommonDialogs;
      const events = yield* AsyncTaskEvents;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      return SqlTaskConfirmationStartup.of({
        confirmation: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.sync(() => new SqlQueryAsyncTaskConfirmationBootstrap(tasks.legacy, dialogs, events)),
            confirmation => Effect.sync(() => confirmation.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-async-task-confirmation',
  effectLayer: SqlTaskConfirmationStartup.layer.pipe(Layer.provide(Layer.mergeAll(coreRootLayer, CommonDialogs.layer, Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlTaskConfirmationStartup).confirmation), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlTaskConfirmationStartup).locale, App));
  },
});
