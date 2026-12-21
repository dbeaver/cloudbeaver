/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductEvents } from '@cloudbeaver/core-events/module';
import { acquireTasks } from '@cloudbeaver/core-task-manager/module';
import type { TaskManagerService } from '@cloudbeaver/core-task-manager';

class ManagedTasks extends Context.Service<ManagedTasks, TaskManagerService>()('cloudbeaver/ManagedTasks') {}

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { TaskManagerPluginBootstrap } from './TaskManagerPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

class TaskNotifications extends Context.Service<TaskNotifications>()('cloudbeaver/TaskNotifications', {
  make: Effect.gen(function* acquireTaskNotifications() {
    const { notifications } = yield* ProductEvents;
    const tasks = yield* ManagedTasks;
    const bootstrap = yield* Effect.acquireRelease(
      Effect.sync(() => new TaskManagerPluginBootstrap(tasks, notifications)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return { bootstrap };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-task-manager',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const tasks = acquireTasks(services);

      if (!tasks) {
        throw new Error('Missing application tasks');
      }

      const inputs = Context.make(ProductEvents, Context.getUnsafe(services, ProductEvents)).pipe(Context.add(ManagedTasks, tasks));
      const owned = Context.get(registration.acquire(TaskNotifications.layer, inputs), TaskNotifications);
      serviceCollection.addTransient(TaskManagerPluginBootstrap, value(owned.bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.bootstrap);

      return;
    }

    serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, TaskManagerPluginBootstrap);
  },
});
