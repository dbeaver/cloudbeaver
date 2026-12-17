/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, Dependency, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { SqlScriptErrorService } from './SqlResultTabs/SqlScriptErrorService.js';
import { SqlResultTabsService } from './SqlResultTabs/SqlResultTabsService.js';
import { SqlQueryResultService } from './SqlResultTabs/SqlQueryResultService.js';
import { OutputMenuService } from './SqlResultTabs/OutputLogs/OutputMenuService.js';
import { OutputLogsService } from './SqlResultTabs/OutputLogs/OutputLogsService.js';
import { OutputLogsResource } from './SqlResultTabs/OutputLogs/OutputLogsResource.js';
import { OutputLogsEventHandler } from './SqlResultTabs/OutputLogs/OutputLogsEventHandler.js';
import { SqlEditorView } from './SqlEditorView.js';
import { SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlEditorService } from './SqlEditorService.js';
import { SqlEditorModeService } from './SqlEditorModeService.js';
import { SqlEditorBootstrap } from './SqlEditorBootstrap.js';
import { SqlDialectInfoService } from './SqlDialectInfoService.js';
import { SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { LocalStorageSqlDataSourceService } from './SqlDataSource/LocalStorage/LocalStorageSqlDataSourceService.js';
import { SqlEditorMenuService } from './SqlEditorMenuService.js';
import { SqlEditorModel } from './SqlEditorModel/SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModel/SqlEditorModelService.js';
import { SqlEditorPermissionService } from './SqlEditorPermissionService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor',

  configure: serviceCollection => {
    serviceCollection
      .addTransient(SqlEditorModel)
      .addSingleton(Bootstrap, proxy(SqlEditorBootstrap))
      .addSingleton(Dependency, proxy(SqlEditorSettingsService))
      .addSingleton(Dependency, proxy(OutputLogsResource))
      .addSingleton(SqlQueryService)
      .addSingleton(SqlScriptErrorService)
      .addSingleton(SqlResultTabsService)
      .addSingleton(SqlQueryResultService)
      .addSingleton(OutputMenuService)
      .addSingleton(OutputLogsService)
      .addSingleton(OutputLogsResource)
      .addSingleton(OutputLogsEventHandler)
      .addSingleton(SqlEditorView)
      .addSingleton(SqlEditorSettingsService)
      .addSingleton(SqlEditorService)
      .addSingleton(SqlEditorModeService)
      .addSingleton(SqlEditorBootstrap)
      .addSingleton(SqlDialectInfoService)
      .addSingleton(SqlDataSourceService)
      .addSingleton(LocalStorageSqlDataSourceService)
      .addSingleton(SqlEditorModelService)
      .addSingleton(SqlEditorMenuService)
      .addSingleton(SqlEditorPermissionService);
  },
});
