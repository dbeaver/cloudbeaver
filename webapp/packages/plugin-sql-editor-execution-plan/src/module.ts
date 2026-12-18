/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';

import { SqlExecutionPlanMenuService } from './SqlExecutionPlanMenuService.js';
import { SqlExecutionPlanResultService } from './SqlExecutionPlanResultService.js';
import { SqlExecutionPlanService } from './SqlExecutionPlanService.js';
import { SqlExecutionPlanViewRegistrationService } from './SqlExecutionPlanViewRegistrationService.js';
import { SqlExecutionPlanViewService } from './SqlExecutionPlanViewService.js';
import { SqlEditorExecutionPlanBootstrap } from './SqlEditorExecutionPlanBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-execution-plan',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, SqlEditorExecutionPlanBootstrap)
      .addSingleton(SqlExecutionPlanService)
      .addSingleton(SqlExecutionPlanViewService)
      .addSingleton(SqlExecutionPlanViewRegistrationService)
      .addSingleton(SqlExecutionPlanMenuService)
      .addSingleton(SqlExecutionPlanResultService);
  },
});
