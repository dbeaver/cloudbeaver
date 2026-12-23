/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SqlExecutionPlanViewRegistrationService } from './SqlExecutionPlanViewRegistrationService.js';
import { SqlExecutionPlanMenuService } from './SqlExecutionPlanMenuService.js';
import { SqlExecutionPlanResultService } from './SqlExecutionPlanResultService.js';

@injectable(() => [SqlExecutionPlanViewRegistrationService, SqlExecutionPlanMenuService, SqlExecutionPlanResultService])
export class SqlEditorExecutionPlanBootstrap extends Bootstrap {
  constructor(
    private readonly sqlExecutionPlanViewRegistrationService: SqlExecutionPlanViewRegistrationService,
    private readonly sqlExecutionPlanMenuService: SqlExecutionPlanMenuService,
    private readonly sqlExecutionPlanResultService: SqlExecutionPlanResultService,
  ) {
    super();
  }

  override register(): void {
    this.sqlExecutionPlanViewRegistrationService.register();
    this.sqlExecutionPlanMenuService.register();
    this.sqlExecutionPlanResultService.register();
  }
}
