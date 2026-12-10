/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer, type AnyLayer } from '@cloudbeaver/core-di';
import { SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { SqlScriptErrorService } from './SqlResultTabs/SqlScriptErrorService.js';
import { SqlResultTabsService } from './SqlResultTabs/SqlResultTabsService.js';
import { SqlQueryResultService } from './SqlResultTabs/SqlQueryResultService.js';
import { OutputMenuBootstrap } from './SqlResultTabs/OutputLogs/OutputMenuBootstrap.js';
import { OutputLogsService } from './SqlResultTabs/OutputLogs/OutputLogsService.js';
import { OutputLogsResource } from './SqlResultTabs/OutputLogs/OutputLogsResource.js';
import { OutputLogsEventHandler } from './SqlResultTabs/OutputLogs/OutputLogsEventHandler.js';
import { SqlEditorView } from './SqlEditorView.js';
import { SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlEditorService } from './SqlEditorService.js';
import { SqlEditorModeService } from './SqlEditorModeService.js';
import { SqlEditorGroupTabsBootstrap } from './SqlEditorGroupTabsBootstrap.js';
import { SqlDialectInfoService } from './SqlDialectInfoService.js';
import { SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { LocalStorageSqlDataSourceBootstrap } from './SqlDataSource/LocalStorage/LocalStorageSqlDataSourceBootstrap.js';
import { MenuBootstrap } from './MenuBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { SqlEditorModel } from './SqlEditorModel/SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModel/SqlEditorModelService.js';
import { SqlEditorPermissionService } from './SqlEditorPermissionService.js';

const moduleLayer: AnyLayer = Layer.wire(
  Layer.transient(SqlEditorModel),
  Layer.classes(
    LocaleService,
    LocalStorageSqlDataSourceBootstrap,
    MenuBootstrap,
    OutputMenuBootstrap,
    SqlEditorGroupTabsBootstrap,
    SqlEditorSettingsService,
    OutputLogsResource,
    SqlQueryService,
    SqlScriptErrorService,
    SqlResultTabsService,
    SqlQueryResultService,
    OutputLogsService,
    OutputLogsEventHandler,
    SqlEditorView,
    SqlEditorService,
    SqlEditorModeService,
    SqlDialectInfoService,
    SqlDataSourceService,
    SqlEditorModelService,
    SqlEditorPermissionService,
  ),
);

export default moduleLayer;
