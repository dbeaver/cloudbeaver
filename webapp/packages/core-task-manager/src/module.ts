/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ModuleRegistry, value, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { TaskManagerService } from './TaskManagerService.js';

import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

class Tasks extends Context.Service<Tasks, TaskManagerService>()('cloudbeaver/Tasks') {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(
      Effect.sync(() => new TaskManagerService()),
      owner => Effect.sync(() => owner.dispose()),
    ),
  );
}

export function acquireTasks(services?: ApplicationServices): TaskManagerService | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
  return registration && Context.get(registration.acquire(Tasks.layer, Context.empty()), Tasks);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-task-manager',

  configure: (serviceCollection, _after?: RegisterAfterBootstrap, _slot?: RegisterBootstrapSlot, services?: ApplicationServices) => {
    const tasks = acquireTasks(services);

    if (tasks) {
      serviceCollection.addTransient(TaskManagerService, value(tasks));
      return;
    }

    serviceCollection.addSingleton(TaskManagerService);
  },
});
