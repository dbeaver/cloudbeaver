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
import { AsyncTaskConfirmationBootstrap } from './AsyncTaskConfirmationBootstrap.js';

class TaskConfirmationStartup extends Context.Service<TaskConfirmationStartup, {
  readonly locale: LocaleService;
  readonly confirmation: Effect.Effect<AsyncTaskConfirmationBootstrap>;
}>()('@cloudbeaver/plugin-async-task-confirmation/TaskConfirmationStartup') {
  static readonly layer = Layer.effect(
    TaskConfirmationStartup,
    Effect.gen(function* makeTaskConfirmationStartup() {
      const localization = yield* Localization;
      const tasks = yield* AsyncTasks;
      const dialogs = yield* CommonDialogs;
      const events = yield* AsyncTaskEvents;
      const scope = yield* Effect.scope;

      return TaskConfirmationStartup.of({
        locale: new LocaleService(localization),
        confirmation: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.sync(() => new AsyncTaskConfirmationBootstrap(tasks.legacy, dialogs, events)),
            confirmation => Effect.sync(() => confirmation.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-async-task-confirmation',
  effectLayer: TaskConfirmationStartup.layer.pipe(Layer.provide(Layer.mergeAll(Localization.layer, coreRootLayer, CommonDialogs.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(TaskConfirmationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TaskConfirmationStartup).confirmation), App));
  },
});
