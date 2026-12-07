/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { resolveSqlQueryService } from './SqlResultTabs/sqlQueryServiceRegistration.js';
import { SqlScriptErrorService } from './SqlResultTabs/SqlScriptErrorService.js';
import { SqlResultTabsService } from './SqlResultTabs/SqlResultTabsService.js';
import { SqlQueryResultService } from './SqlResultTabs/SqlQueryResultService.js';
import { OutputMenuBootstrap } from './SqlResultTabs/OutputLogs/OutputMenuBootstrap.js';
import { OutputLogsService } from './SqlResultTabs/OutputLogs/OutputLogsService.js';
import { OutputLogsHistory } from './SqlResultTabs/OutputLogs/OutputLogsHistory.js';
import { OutputLogsEventHandler } from './SqlResultTabs/OutputLogs/OutputLogsEventHandler.js';
import { SqlEditorView } from './SqlEditorView.js';
import { SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlEditorService } from './SqlEditorService.js';
import { SqlEditorModeService } from './SqlEditorModeService.js';
import { SqlEditorGroupTabsBootstrap } from './SqlEditorGroupTabsBootstrap.js';
import { SqlDialectInfoService } from './SqlDialectInfoService.js';
import { SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { resolveSqlDataSourceService } from './SqlDataSource/sqlDataSourceRegistration.js';
import { LocalStorageSqlDataSourceBootstrap } from './SqlDataSource/LocalStorage/LocalStorageSqlDataSourceBootstrap.js';
import { MenuBootstrap } from './MenuBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { SqlEditorModel } from './SqlEditorModel/SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModel/SqlEditorModelService.js';
import { resolveSqlEditorModelService } from './SqlEditorModel/sqlEditorModelRegistration.js';
import { SqlEditorPermissionService } from './SqlEditorPermissionService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection.addTransient(SqlEditorModel);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      serviceCollection.addSingleton(SqlEditorModelService, resolveSqlEditorModelService);

      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(LocalStorageSqlDataSourceBootstrap));
      registerBootstrapSlot(provider => provider.getService(MenuBootstrap));
      registerBootstrapSlot(provider => provider.getService(OutputMenuBootstrap));
      registerBootstrapSlot(provider => provider.getService(OutputLogsHistory));
      registerBootstrapSlot(provider => provider.getService(SqlEditorGroupTabsBootstrap));
    } else {
      serviceCollection
        .addSingleton(SqlEditorModelService)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(LocalStorageSqlDataSourceBootstrap))
        .addSingleton(Bootstrap, proxy(MenuBootstrap))
        .addSingleton(Bootstrap, proxy(OutputMenuBootstrap))
        .addSingleton(Bootstrap, proxy(OutputLogsHistory))
        .addSingleton(Bootstrap, proxy(SqlEditorGroupTabsBootstrap));
    }

    serviceCollection
      .addSingleton(SqlQueryService, resolveSqlQueryService)
      .addSingleton(SqlScriptErrorService)
      .addSingleton(SqlResultTabsService)
      .addSingleton(SqlQueryResultService)
      .addSingleton(OutputMenuBootstrap)
      .addSingleton(OutputLogsService)
      .addSingleton(OutputLogsHistory)
      .addSingleton(OutputLogsEventHandler)
      .addSingleton(SqlEditorView)
      .addSingleton(SqlEditorSettingsService)
      .addSingleton(SqlEditorService)
      .addSingleton(SqlEditorModeService)
      .addSingleton(SqlEditorGroupTabsBootstrap)
      .addSingleton(SqlDialectInfoService)
      .addSingleton(SqlDataSourceService, resolveSqlDataSourceService)
      .addSingleton(LocalStorageSqlDataSourceBootstrap)
      .addSingleton(MenuBootstrap)
      .addSingleton(SqlEditorPermissionService);
  },
});
