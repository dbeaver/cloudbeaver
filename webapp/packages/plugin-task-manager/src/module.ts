/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { TaskQueue } from '@cloudbeaver/core-task-manager';

import { TaskManagerPluginBootstrap } from './TaskManagerPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class TaskManagerStartup extends Context.Service<
  TaskManagerStartup,
  { readonly locale: LocaleService; readonly tasks: Effect.Effect<TaskManagerPluginBootstrap> }
>()('@cloudbeaver/plugin-task-manager/TaskManagerStartup') {
  static readonly layer = Layer.effect(
    TaskManagerStartup,
    Effect.gen(function* makeTaskManagerStartup() {
      const localization = yield* Localization;
      const queue = yield* TaskQueue;
      const notifications = yield* Notifications;
      const scope = yield* Effect.scope;

      return TaskManagerStartup.of({
        locale: new LocaleService(localization),
        tasks: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(notifications.service, service => new TaskManagerPluginBootstrap(queue, service)),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-task-manager',
  effectLayer: TaskManagerStartup.layer.pipe(Layer.provide(Layer.mergeAll(Localization.layer, TaskQueue.layer, notificationsLayer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(TaskManagerStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TaskManagerStartup).tasks), App));
  },
});
