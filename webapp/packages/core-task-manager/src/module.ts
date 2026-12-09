/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { App, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { TaskManagerService, TaskQueue } from './TaskManagerService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-task-manager',
  effectLayer: TaskQueue.layer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(TaskManagerService, factory(app => app.getEffectService(TaskQueue), App));
  },
});
