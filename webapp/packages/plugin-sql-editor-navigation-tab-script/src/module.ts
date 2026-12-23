/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, Dependency, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { ResourceSqlDataSourceService } from './ResourceSqlDataSourceService.js';
import { SqlEditorTabResourceService } from './SqlEditorTabResourceService.js';
import { SqlEditorNavigationTabScriptBootstrap } from './SqlEditorNavigationTabScriptBootstrap.js';
import { ResourceEditorSettingsService } from './ResourceEditorSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab-script',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ResourceEditorSettingsService))
      .addSingleton(ResourceSqlDataSourceService)
      .addSingleton(Bootstrap, SqlEditorNavigationTabScriptBootstrap)
      .addSingleton(ResourceEditorSettingsService)
      .addSingleton(SqlEditorTabResourceService);
  },
});
